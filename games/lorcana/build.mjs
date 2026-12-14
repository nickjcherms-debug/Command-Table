#!/usr/bin/env node
// Builds the browser Lorcana engine from the pinned TheCardGoat/tcg-engines commit.
//
//   node games/lorcana/build.mjs            fetch (if needed), install, bundle
//   node games/lorcana/build.mjs --test     ...run the CR conformance tests and the Node AI-vs-AI test (needs Bun)
//   node games/lorcana/build.mjs --smoke    ...play AI-vs-AI matches with the bundle in Chromium
//
// Output: games/lorcana/dist/lorcana-engine.js (ES module, gitignored).
// The upstream source is fetched into games/lorcana/.tcg (gitignored) and never
// committed here; engine.json pins the exact commit.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "engine.json"), "utf8"));
const tcg = join(here, ".tcg");
const lorcana = join(tcg, "submodules", "lorcana");
const agnostic = join(tcg, "submodules", "agnostic-simulator");
const pkg = (name) => join(lorcana, "packages", "lorcana", name);
const outFile = join(here, "dist", "lorcana-engine.js");
const require = createRequire(import.meta.url);

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, CI: "1" } });
const git = (args) => execFileSync("git", ["-C", tcg, ...args], { encoding: "utf8" }).trim();

function fetchSource() {
  if (existsSync(join(tcg, ".git"))) {
    if (git(["rev-parse", "HEAD"]) === pin.commit) return false;
  } else {
    mkdirSync(tcg, { recursive: true });
    git(["init", "-q"]);
    git(["remote", "add", "origin", pin.repository]);
    // Only the two workspaces the Lorcana engine needs, not the other games.
    git(["sparse-checkout", "set", "submodules/lorcana", "submodules/agnostic-simulator"]);
  }
  console.log(`[lorcana] fetching ${pin.repository} ${pin.commit.slice(0, 12)}`);
  run("git", ["-C", tcg, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", pin.commit]);
  run("git", ["-C", tcg, "checkout", "-q", "--force", "FETCH_HEAD"]);
  run("git", ["-C", tcg, "clean", "-q", "-fdx", "-e", "node_modules"]);
  return true;
}

// Each upstream workspace with its own pinned pnpm, whatever pnpm this machine has.
function pnpmIn(dir, args) {
  const pinned = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).packageManager ?? "pnpm@10";
  run("npx", ["-y", pinned, ...args], dir);
}

function install() {
  pnpmIn(agnostic, ["install", "--frozen-lockfile", "--ignore-scripts", "--filter", "@tcg/bot-core...", "--filter", "@tcg/protocol...", "--filter", "@tcg/shared..."]);
  pnpmIn(lorcana, ["install", "--frozen-lockfile", "--ignore-scripts", "--filter", "@tcg/lorcana-server-adapter..."]);
  // The engine's log messages are compiled from its inlang project (upstream does this in its build script).
  run(join(pkg("lorcana-engine"), "node_modules", ".bin", "paraglide-js"), ["compile", "--project", "./project.inlang", "--outdir", "./src/i18n/paraglide"], pkg("lorcana-engine"));
}

// Our files go inside the upstream packages so they resolve the engine by package name.
const OVERLAYS = [
  { from: join(here, "overlay"), to: join(pkg("lorcana-server-adapter"), "src", "__commandtable") },
  { from: join(here, "conformance"), to: join(pkg("lorcana-cards"), "src", "__commandtable") },
];

function placeOverlays() {
  for (const { from, to } of OVERLAYS) {
    rmSync(to, { recursive: true, force: true });
    cpSync(from, to, { recursive: true });
  }
}

// Every rule in the registry must point at a conformance test that exists.
function checkRegistry() {
  const registry = JSON.parse(readFileSync(join(here, "rules.json"), "utf8"));
  const tests = readdirSync(join(here, "conformance")).map((f) => readFileSync(join(here, "conformance", f), "utf8")).join("\n");
  const missing = Object.entries(registry.rules).filter(([, r]) => !tests.includes(`"${r.test}`));
  if (missing.length) throw new Error(`[lorcana] rules.json names tests that don't exist: ${missing.map(([id]) => id).join(", ")}`);
  console.log(`[lorcana] rules registry ${registry.version}: ${Object.keys(registry.rules).length} rules, all with tests`);
}

function test() {
  checkRegistry();
  run("bun", ["test", "src/__commandtable"], pkg("lorcana-cards"));
  run("bun", ["test", "src/__commandtable"], pkg("lorcana-server-adapter"));
}

async function bundle() {
  const esbuild = require("esbuild");
  mkdirSync(dirname(outFile), { recursive: true });
  await esbuild.build({
    entryPoints: [join(OVERLAYS[0].to, "entry.ts")],
    outfile: outFile,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "eof",
    banner: {
      js: `/*! Lorcana engine: ${pin.repository} @ ${pin.commit}\n${readFileSync(join(lorcana, "LICENSE"), "utf8").replaceAll("*/", "* /")}*/`,
    },
    define: { __LORCANA_COMMIT__: JSON.stringify(pin.commit) },
    logLevel: "warning",
  });
  const bytes = statSync(outFile).size;
  console.log(`[lorcana] wrote ${relative(process.cwd(), outFile)} (${(bytes / 1e6).toFixed(1)} MB)`);
}

async function smoke() {
  const { chromium } = require(process.env.LORCANA_PLAYWRIGHT ?? "playwright");
  const { createServer } = await import("node:http");
  const page = `<script type="module">
    import { playBotMatch } from "/engine.js";
    try { window.result = [1, 2, 3].map((seed) => playBotMatch({ seed })); }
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
    const pageErrors = [];
    tab.on("pageerror", (error) => pageErrors.push(String(error)));
    await tab.goto(`http://127.0.0.1:${server.address().port}/`);
    await tab.waitForFunction(() => window.result, null, { timeout: 300_000 });
    const result = await tab.evaluate(() => window.result);
    console.log("[lorcana] smoke matches:", JSON.stringify(result));
    const failed = result.crashed || result.some((m) => m.reason !== "finished" || Math.max(...m.lore) < 20 || m.errors.length > 0);
    if (failed || pageErrors.length > 0) {
      console.error("[lorcana] smoke match failed", pageErrors);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.close();
  }
}

const fetched = fetchSource();
if (fetched || !existsSync(join(lorcana, "node_modules"))) install();
placeOverlays();
if (process.argv.includes("--test")) test();
await bundle();
if (process.argv.includes("--smoke")) await smoke();
