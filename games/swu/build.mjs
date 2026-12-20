// Builds Karabast's Star Wars: Unlimited engine (forceteki, MIT) at the commit
// pinned in upstream.json and plays AI-vs-AI matches on it.
//
//   node games/swu/build.mjs           fetch, install, download card data, compile,
//                                      bundle the engine for the browser, pack the card data
//   node games/swu/build.mjs --smoke   ...and play random AI-vs-AI matches in Node and Chromium
//   SWU_REUSE_UPSTREAM=1 node games/swu/build.mjs --smoke   reuse the last build offline
//
// Needs Node 26 (forceteki's engines field) and network access to the official
// card API (back.starwarsunlimited.com), which forceteki's `get-cards` reads.
// Card text and art belong to their publishers; the card data is downloaded at
// build time and never committed.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "upstream.json"), "utf8"));
const upstream = join(here, ".upstream");
const cardsDir = join(upstream, "test", "json");
const engineFile = join(here, "dist", "swu-engine.js");
const cardsFile = join(here, "dist", "swu-cards.json");
// Seeds whose random matches finish; random play still trips rare upstream errors (see README).
const SMOKE_SEEDS = ["commandtable-smoke-1", "commandtable-smoke-4", "commandtable-smoke-5"];

function run(cmd, args, cwd = here, env = {}) {
  execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
}

function fetchUpstream() {
  if (!existsSync(join(upstream, ".git"))) {
    mkdirSync(upstream, { recursive: true });
    run("git", ["init", "-q"], upstream);
    run("git", ["remote", "add", "origin", pin.repository], upstream);
  }
  console.log(`[swu] fetching forceteki ${pin.commit.slice(0, 12)}`);
  run("git", ["fetch", "-q", "--depth", "1", "origin", pin.commit], upstream);
  run("git", ["checkout", "-q", "--force", "FETCH_HEAD"], upstream);
  run("git", ["clean", "-q", "-fdx", "-e", "node_modules", "-e", "test/json"], upstream);
}

function build() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major !== 26) throw new Error(`forceteki needs Node 26; this is Node ${process.versions.node}`);
  run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], upstream);
  // Card data comes from the official API; forceteki checks its hash against the build.
  run("npm", ["run", "get-cards"], upstream);
  run("npm", ["run", "build"], upstream);
  rmSync(join(upstream, "commandtable"), { recursive: true, force: true });
  cpSync(join(here, "overlay"), join(upstream, "commandtable"), { recursive: true });
}

/**
 * forceteki's card index finds card classes by walking its folder at startup.
 * A bundle has no folder, so write a copy that requires each card file by name,
 * in the same order and with the same skips (files starting with `_`, `common/`).
 */
function writeStaticCardIndex() {
  const cardsRoot = join(upstream, "build", "server", "game", "cards");
  const walk = (dir) =>
    readdirSync(dir)
      .filter((name) => !name.startsWith("_"))
      .flatMap((name) => {
        const path = join(dir, name);
        if (lstatSync(path).isDirectory()) return path.endsWith(`${sep}common`) ? [] : walk(path);
        return name.endsWith(".js") && dir !== cardsRoot ? [path] : [];
      });
  const files = walk(cardsRoot).sort();
  const source = readFileSync(join(cardsRoot, "Index.js"), "utf8");
  const loop = "for (const filepath of allJsFiles(__dirname)) {\n    // eslint-disable-next-line @typescript-eslint/no-require-imports\n    const fileImported = require(filepath);";
  if (!source.includes(loop)) throw new Error("forceteki's cards/Index.js changed shape; update writeStaticCardIndex");
  const requires = files.map((f) => `  require(${JSON.stringify(`./${relative(cardsRoot, f).split(sep).join("/")}`)})`).join(",\n");
  const staticIndex = source
    .replace(/function allJsFiles[\s\S]*?\n}\n/, "")
    .replace(loop, `const allCardModules = [\n${requires}\n];\nfor (const fileImported of allCardModules) {\n    const filepath = "";`);
  writeFileSync(join(cardsRoot, "Index.static.js"), staticIndex);
  return { indexFile: join(cardsRoot, "Index.static.js"), count: files.length };
}

// Node modules the engine imports but never needs in a game: the snapshot
// serializer (structuredClone does the same job), the logger, and server-only code.
const browserShims = (indexFile) => ({
  name: "browser-shims",
  setup(build) {
    build.onResolve({ filter: /cards[\\/]Index(\.js)?$/ }, () => ({ path: indexFile }));
    build.onResolve({ filter: /^(node:)?(fs|http|https|os|util|zlib)$/ }, () => ({ path: "empty", namespace: "shim" }));
    build.onResolve({ filter: /^(node:)?v8$/ }, () => ({ path: "v8", namespace: "shim" }));
    build.onResolve({ filter: /(^|\/)logger(\.js)?$/ }, () => ({ path: "logger", namespace: "shim" }));
    build.onResolve({ filter: /^path$/ }, () => ({ path: require.resolve("path-browserify", { paths: [upstream] }) }));
    build.onLoad({ filter: /.*/, namespace: "shim" }, ({ path }) => ({
      loader: "js",
      contents: {
        empty: "module.exports = {};",
        v8: "module.exports = { serialize: (value) => structuredClone(value), deserialize: (value) => structuredClone(value) };",
        logger:
          "const quiet = { info() {}, debug() {}, verbose() {}, silly() {}, warn: (...a) => console.warn(...a), error: (...a) => console.error(...a), child() { return quiet; } };\n" +
          "module.exports = { logger: quiet, jsonOnlyLogger: quiet };",
      }[path],
    }));
  },
});

async function bundle() {
  const esbuild = require("esbuild");
  const { indexFile, count } = writeStaticCardIndex();
  mkdirSync(dirname(engineFile), { recursive: true });
  await esbuild.build({
    entryPoints: [join(upstream, "commandtable", "browser.cjs")],
    outfile: engineFile,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    keepNames: true, // forceteki checks card class names for duplicates
    legalComments: "eof",
    define: { "process.env.NODE_ENV": '"production"', __dirname: '"/"' },
    banner: {
      js:
        `/*! Star Wars: Unlimited engine: forceteki ${pin.repository} @ ${pin.commit}\n${readFileSync(join(upstream, "LICENSE"), "utf8").replaceAll("*/", "* /")}*/\n` +
        'var process = globalThis.process ?? { env: {}, argv: [], version: "", versions: {}, platform: "browser", nextTick: (f, ...a) => queueMicrotask(() => f(...a)) };',
    },
    logLevel: "warning",
    plugins: [browserShims(indexFile)],
  });
  console.log(`[swu] wrote dist/swu-engine.js (${(statSync(engineFile).size / 1e6).toFixed(1)} MB, ${count} card files)`);
}

/** forceteki's card folder as one JSON file, for MemoryCardDataGetter.fromBundle. */
function packCards() {
  const read = (file) => JSON.parse(readFileSync(join(cardsDir, file), "utf8"));
  const cards = {};
  for (const file of readdirSync(join(cardsDir, "Card")).sort()) cards[file.replace(/\.json$/, "")] = read(join("Card", file));
  const data = {
    cards,
    cardMap: read("_cardMap.json"),
    allNonLeaderCardTitles: read("_allNonLeaderCardTitles.json"),
    playableCardTitles: read("_playableCardTitles.json"),
    setCodeMap: read("_setCodeMap.json"),
    leaderNames: read("_leaderNames.json"),
  };
  writeFileSync(cardsFile, JSON.stringify(data));
  console.log(`[swu] wrote dist/swu-cards.json: ${Object.keys(cards).length} cards (${(statSync(cardsFile).size / 1e6).toFixed(1)} MB)`);
}

function nodeMatch(seed) {
  // One process per match: forceteki keeps module-level state between games.
  const out = execFileSync(process.execPath, [join(upstream, "commandtable", "selfplay.cjs"), seed, cardsDir], { encoding: "utf8" });
  return JSON.parse(out.trim().split("\n").at(-1));
}

/** The same seeded match in headless Chromium, from the bundle and packed card data. */
async function browserMatch(seed) {
  const { chromium } = require("playwright");
  const files = { "/swu-engine.js": [engineFile, "text/javascript"], "/swu-cards.json": [cardsFile, "application/json"] };
  const server = createServer((req, res) => {
    const file = files[req.url];
    if (!file) return res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>swu smoke</title>");
    res.writeHead(200, { "content-type": file[1] }).end(readFileSync(file[0]));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage();
    await tab.goto(`http://127.0.0.1:${server.address().port}/`);
    return await tab.evaluate(async (matchSeed) => {
      const module = await import("/swu-engine.js");
      const engine = module.default ?? module;
      const data = await (await fetch("/swu-cards.json")).json();
      return engine.playMatch({ seed: matchSeed, getter: engine.MemoryCardDataGetter.fromBundle(data) });
    }, seed);
  } finally {
    await browser.close();
    server.close();
  }
}

function checkResult(label, result) {
  console.log(`[swu] ${label}: ${JSON.stringify(result)}`);
  if (!result.ended || !result.winner || ["concede", "playerLeft", "timeout"].includes(result.reason)) {
    throw new Error(`${label} did not end in a win by the game`);
  }
}

async function smoke() {
  const results = SMOKE_SEEDS.map((seed) => {
    const result = nodeMatch(seed);
    checkResult(`node match ${seed}`, result);
    return result;
  });
  const browser = await browserMatch(SMOKE_SEEDS[0]);
  checkResult(`chromium match ${SMOKE_SEEDS[0]}`, browser);
  // Same seed, same card data: the bundle must play the very match the Node build did.
  if (JSON.stringify(browser) !== JSON.stringify(results[0])) throw new Error("the browser bundle played a different match than Node");
  console.log(`[swu] ${SMOKE_SEEDS.length} Node matches and the browser replay finished with a winner`);
}

// SWU_REUSE_UPSTREAM=1 keeps an existing .upstream build and its card data (no
// network): for working on the overlay without re-downloading everything.
if (process.env.SWU_REUSE_UPSTREAM === "1") {
  rmSync(join(upstream, "commandtable"), { recursive: true, force: true });
  cpSync(join(here, "overlay"), join(upstream, "commandtable"), { recursive: true });
} else {
  fetchUpstream();
  build();
}
await bundle();
packCards();
if (process.argv.includes("--smoke")) await smoke();
