#!/usr/bin/env node
// Builds the browser Gundam engine and its card database from the pinned
// tcg-engines commit.
//
//   node games/gundam/build.mjs            fetch (if needed), install, bundle, write the card database
//   node games/gundam/build.mjs --smoke    ...and play AI-vs-AI matches in Node and in Chromium
//
// Output (gitignored): games/gundam/dist/gundam-engine.js (ES module) and
// games/gundam/dist/gundam-cards.json (every card: text, stats, image). The
// upstream source is fetched into games/gundam/.upstream (gitignored) and
// never committed; upstream.json pins it.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "upstream.json"), "utf8"));
const upstream = join(here, ".upstream");
const workspace = join(upstream, "submodules", "gundam");
const agnostic = join(upstream, "submodules", "agnostic-simulator");
const benchPkg = join(workspace, "tools", "bot-bench");
const overlayDir = join(benchPkg, "__commandtable");
const outFile = join(here, "dist", "gundam-engine.js");
const cardsFile = join(here, "dist", "gundam-cards.json");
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
    // Only Gundam and the shared packages its engine links to, not the other games.
    git(["sparse-checkout", "set", "submodules/gundam", "submodules/agnostic-simulator/packages", "submodules/agnostic-simulator/patches"]);
  }
  console.log(`[gundam] fetching tcg-engines ${pin.commit.slice(0, 12)}`);
  run("git", ["-C", upstream, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", pin.commit]);
  run("git", ["-C", upstream, "checkout", "-q", "--force", "FETCH_HEAD"]);
  run("git", ["-C", upstream, "clean", "-q", "-fdx", "-e", "node_modules"]);
  return true;
}

function pnpmIn(dir, args) {
  const pinned = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).packageManager ?? "pnpm@10";
  run("npx", ["-y", pinned, ...args], dir);
}

function install() {
  pnpmIn(join(agnostic), ["install", "--ignore-scripts", "--no-frozen-lockfile", "--filter", "@tcg/bot-core...", "--filter", "@tcg/engine-core...", "--filter", "@tcg/card-model..."]);
  pnpmIn(workspace, ["install", "--ignore-scripts", "--no-frozen-lockfile", "--filter", "@tcg/gundam-bot-bench..."]);
}

function placeOverlay() {
  rmSync(overlayDir, { recursive: true, force: true });
  cpSync(join(here, "overlay"), overlayDir, { recursive: true });
}

// Upstream's @tcg/* packages export built files from dist/ (or TypeScript
// sources under a "types" condition); bundle their TypeScript sources.
const tcgSourcePlugin = {
  name: "tcg-sources",
  setup(build) {
    build.onResolve({ filter: /^@tcg\// }, ({ path, resolveDir }) => {
      const [scope, name, ...rest] = path.split("/");
      const pkgDir = dirname(require.resolve(`${scope}/${name}/package.json`, { paths: [resolveDir] }));
      const exportsMap = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).exports ?? {};
      const entry = exportsMap[rest.length ? `./${rest.join("/")}` : "."];
      const target = typeof entry === "string" ? entry : (entry?.types ?? entry?.default);
      if (!target) return undefined;
      return { path: join(pkgDir, target) };
    });
  },
};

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
      js: `/*! Gundam engine: tcg-engines ${pin.repository} @ ${pin.commit}\n${readFileSync(join(upstream, "LICENSE"), "utf8").replaceAll("*/", "* /")}*/`,
    },
    logLevel: "warning",
    nodePaths: [join(benchPkg, "node_modules"), join(workspace, "node_modules")],
    plugins: [tcgSourcePlugin],
  });
  console.log(`[gundam] wrote ${relative(process.cwd(), outFile)} (${(statSync(outFile).size / 1e6).toFixed(1)} MB)`);
}

/**
 * One record per card number, for the deck builder and card viewer: printed
 * text, stats and the selected printing's image. `scripted` is true when the
 * card has no rules text or has engine effects for it.
 * shortcut: `scripted` can't tell a partly scripted card from a complete one;
 * use upstream's card audit once it is part of the bundle.
 */
export function buildCardDatabase(cards) {
  const stats = ["level", "cost", "ap", "hp", "color", "traits", "zones"];
  return {
    game: "gundam",
    cards: cards
      .map((card) => ({
        id: card.cardNumber,
        name: card.displayName ?? card.name,
        type: card.type,
        text: card.rulesText ?? "",
        ...Object.fromEntries(stats.filter((k) => card[k] !== undefined).map((k) => [k, card[k]])),
        set: card.set?.code ?? null,
        image: card.imageUrl ?? null,
        legality: card.legality ?? null,
        scripted: !card.rulesText || (card.effects?.length ?? 0) > 0,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}

function writeCardDatabase(engine) {
  const db = buildCardDatabase(engine.allCards());
  writeFileSync(cardsFile, JSON.stringify(db));
  const scripted = db.cards.filter((c) => c.scripted).length;
  console.log(`[gundam] wrote ${relative(process.cwd(), cardsFile)}: ${db.cards.length} cards, ${scripted} with rules or no text (${(statSync(cardsFile).size / 1e6).toFixed(1)} MB)`);
}

function checkMatch(label, result) {
  console.log(`[gundam] ${label}:`, JSON.stringify(result));
  if (result.crashed) throw new Error(`${label} failed: ${result.crashed}`);
  if (result.termination !== "game-won" || !result.winner) throw new Error(`${label}: the match ended without a winner (${result.termination})`);
}

async function smoke(engine) {
  checkMatch("node bot match 1", engine.playBotMatch({ seed: "commandtable-smoke-1" }));
  checkMatch("node bot match 2", engine.playBotMatch({ seed: "commandtable-smoke-2", decks: ["gd01-mixed", "topdecks-01"] }));
  const { chromium } = require(process.env.GUNDAM_PLAYWRIGHT ?? "playwright");
  const { createServer } = await import("node:http");
  const page = `<script type="module">
    import { playBotMatch } from "/engine.js";
    try { window.result = playBotMatch({ seed: "commandtable-smoke-1" }); }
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
    // The match runs while the page loads, so don't wait for the load event.
    await tab.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "commit" });
    await tab.waitForFunction(() => window.result, null, { timeout: 420_000 });
    const result = await tab.evaluate(() => window.result);
    if (errors.length) result.crashed ??= errors.join("\n");
    checkMatch("chromium bot match", result);
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = new Set(process.argv.slice(2));
  const fetched = fetchUpstream();
  if (fetched || !existsSync(join(benchPkg, "node_modules"))) install();
  placeOverlay();
  await bundle();
  const engine = await import(pathToFileURL(outFile).href);
  writeCardDatabase(engine);
  if (args.has("--smoke")) await smoke(engine);
}
