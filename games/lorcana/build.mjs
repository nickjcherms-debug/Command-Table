#!/usr/bin/env node
// Builds the browser Lorcana engine from the pinned tcg-engines commit.
//
//   node games/lorcana/build.mjs            fetch (if needed), install, bundle
//   node games/lorcana/build.mjs --smoke    ...play an AI-vs-AI match in Node and in Chromium
//   node games/lorcana/build.mjs --client   ...copy the bundle into client/public/lorcana/
//
// Output: games/lorcana/dist/lorcana-engine.js (ES module, gitignored). With
// --client, also client/public/lorcana/engine-<commit>.js and engine.json (also
// gitignored). The upstream source is fetched into games/lorcana/.upstream
// (gitignored) and never committed here; upstream.json pins the exact commit.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "upstream.json"), "utf8"));
const upstream = join(here, ".upstream");
const workspace = join(upstream, "submodules", "lorcana");
const packages = join(workspace, "packages", "lorcana");
const engineSrc = join(packages, "lorcana-engine", "src");
const cardsSrc = join(packages, "lorcana-cards", "src");
const overlayDir = join(packages, "__commandtable");
const outFile = join(here, "dist", "lorcana-engine.js");
const clientDir = join(here, "..", "..", "client", "public", "lorcana");
const require = createRequire(import.meta.url);

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, CI: "1" } });
const git = (args) => execFileSync("git", ["-C", upstream, ...args], { encoding: "utf8" }).trim();

function fetchUpstream() {
  if (existsSync(join(upstream, ".git"))) {
    if (git(["rev-parse", "HEAD"]) === pin.commit) return false;
  } else {
    mkdirSync(upstream, { recursive: true });
    git(["init", "-q"]);
    git(["remote", "add", "origin", pin.repository]);
  }
  console.log(`[lorcana] fetching tcg-engines ${pin.commit.slice(0, 12)}`);
  run("git", ["-C", upstream, "fetch", "-q", "--depth", "1", "origin", pin.commit]);
  run("git", ["-C", upstream, "checkout", "-q", "--force", "FETCH_HEAD"]);
  run("git", ["-C", upstream, "clean", "-q", "-fdx", "-e", "node_modules"]);
  return true;
}

function install() {
  const pinned = JSON.parse(readFileSync(join(workspace, "package.json"), "utf8")).packageManager ?? "pnpm@10";
  run("npx", ["-y", pinned, "install", "--ignore-scripts", "--no-frozen-lockfile",
    "--filter", "@tcg/lorcana-engine...", "--filter", "@tcg/lorcana-cards..."], workspace);
}

function placeOverlay() {
  rmSync(overlayDir, { recursive: true, force: true });
  cpSync(join(here, "overlay"), overlayDir, { recursive: true });
}

async function bundle() {
  const esbuild = require("esbuild");
  mkdirSync(dirname(outFile), { recursive: true });
  await esbuild.build({
    entryPoints: [join(overlayDir, "entry.ts")],
    outfile: outFile,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "eof",
    banner: {
      js: `/*! Lorcana engine: tcg-engines ${pin.repository} @ ${pin.commit}\n${readFileSync(join(workspace, "LICENSE"), "utf8").replaceAll("*/", "* /")}*/`,
    },
    logLevel: "warning",
    // One tsconfig for every file: the deck lists sit in the Svelte simulator,
    // whose tsconfig extends a generated file the install never creates.
    tsconfig: join(packages, "lorcana-engine", "tsconfig.json"),
    alias: {
      "@tcg/lorcana-engine": join(engineSrc, "index.ts"),
      "@tcg/lorcana-cards/cards/sync": join(cardsSrc, "cards", "sync.ts"),
      "@tcg/lorcana-cards": join(cardsSrc, "index.ts"),
      "#lorcana-core": join(engineSrc, "core", "index.ts"),
      "#lorcana-decks": join(packages, "lorcana-simulator", "src", "lib", "features", "simulator-devtools", "deck-fixtures", "index.ts"),
    },
    nodePaths: [join(packages, "lorcana-engine", "node_modules"), join(packages, "lorcana-cards", "node_modules"), join(workspace, "node_modules")],
  });
  console.log(`[lorcana] wrote ${relative(process.cwd(), outFile)} (${(statSync(outFile).size / 1e6).toFixed(1)} MB)`);
}

function checkMatch(label, result) {
  console.log(`[lorcana] ${label}:`, JSON.stringify(result));
  if (result.crashed) throw new Error(`${label} crashed: ${result.crashed}`);
  for (const check of result.deckChecks) {
    if (check.unresolved.length || check.malformed.length || check.cards !== 60) {
      throw new Error(`${label}: a prebuilt deck did not resolve to 60 cards: ${JSON.stringify(check)}`);
    }
  }
  if (!result.winner) throw new Error(`${label}: the match ended without a winner`);
}

async function smoke() {
  const engine = await import(pathToFileURL(outFile).href);
  const decks = [engine.PREBUILT_DECKS[0].cards, engine.PREBUILT_DECKS[2].cards];
  checkMatch("node bot match", engine.playBotMatch({ seed: "commandtable-smoke", decks }));

  const { chromium } = require(process.env.LORCANA_PLAYWRIGHT ?? "playwright");
  const { createServer } = await import("node:http");
  const page = `<script type="module">
    import { playBotMatch, PREBUILT_DECKS } from "/engine.js";
    try { window.result = playBotMatch({ seed: "commandtable-smoke-2", decks: [PREBUILT_DECKS[4].cards, PREBUILT_DECKS[7].cards] }); }
    catch (e) { window.result = { crashed: String(e?.stack ?? e) }; }
  </script>`;
  const server = createServer((req, res) => {
    const js = req.url === "/engine.js";
    res.setHeader("content-type", js ? "text/javascript" : "text/html");
    res.end(js ? readFileSync(outFile) : page);
  });
  await new Promise((ok) => server.listen(0, ok));
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage();
    const errors = [];
    tab.on("pageerror", (e) => errors.push(String(e)));
    await tab.goto(`http://127.0.0.1:${server.address().port}/`);
    await tab.waitForFunction(() => window.result, null, { timeout: 180_000 });
    const result = await tab.evaluate(() => window.result);
    if (errors.length) result.crashed ??= errors.join("\n");
    checkMatch("chromium bot match", result);
  } finally {
    await browser.close();
    server.close();
  }
}

function copyToClient() {
  rmSync(clientDir, { recursive: true, force: true });
  mkdirSync(clientDir, { recursive: true });
  const file = `engine-${pin.commit.slice(0, 12)}.js`;
  cpSync(outFile, join(clientDir, file));
  writeFileSync(join(clientDir, "engine.json"), `${JSON.stringify({ file, commit: pin.commit })}\n`);
  console.log(`[lorcana] copied to client/public/lorcana/${file}`);
}

const args = new Set(process.argv.slice(2));
const fetched = fetchUpstream();
if (fetched || !existsSync(join(workspace, "node_modules"))) install();
placeOverlay();
await bundle();
if (args.has("--smoke")) await smoke();
if (args.has("--client")) copyToClient();
