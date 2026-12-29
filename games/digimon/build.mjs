#!/usr/bin/env node
// Builds the browser Digimon engine from the pinned Aegis commit.
//
//   node games/digimon/build.mjs            fetch (if needed), install, bundle
//   node games/digimon/build.mjs --test     ...type-check and test the overlay against Aegis's source
//   node games/digimon/build.mjs --smoke    ...play an AI-vs-AI match in Chromium
//   node games/digimon/build.mjs --client   ...copy the bundle into client/public/digimon/
//
// Output: games/digimon/dist/digimon-engine.js (ES module, gitignored). With
// --client, also client/public/digimon/engine-<commit>.js and engine.json,
// which the client's Digimon worker loads (also gitignored).
// Aegis's source is fetched into games/digimon/.aegis (gitignored) and never
// committed here; aegis.json pins the exact commit.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "aegis.json"), "utf8"));
const aegis = join(here, ".aegis");
const api = join(aegis, "apps", "api");
const overlayDir = join(api, "src", "__commandtable");
const outFile = join(here, "dist", "digimon-engine.js");
const require = createRequire(import.meta.url);

const clientDir = join(here, "..", "..", "client", "public", "digimon");

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, CI: "1" } });
const git = (args) => execFileSync("git", ["-C", aegis, ...args], { encoding: "utf8" }).trim();

function fetchAegis() {
  if (existsSync(join(aegis, ".git"))) {
    if (git(["rev-parse", "HEAD"]) === pin.commit) return false;
  } else {
    mkdirSync(aegis, { recursive: true });
    git(["init", "-q"]);
    git(["remote", "add", "origin", pin.repository]);
  }
  console.log(`[digimon] fetching Aegis ${pin.commit.slice(0, 12)}`);
  run("git", ["-C", aegis, "fetch", "-q", "--depth", "1", "origin", pin.commit]);
  run("git", ["-C", aegis, "checkout", "-q", "--force", "FETCH_HEAD"]);
  run("git", ["-C", aegis, "clean", "-q", "-fdx", "-e", "node_modules"]);
  return true;
}

function install() {
  // Aegis's game server pulls uWebSockets.js from a GitHub tarball. The browser
  // build never loads it, so point it at a local stub instead of fetching it.
  const manifestPath = join(aegis, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.pnpm ??= {};
  manifest.pnpm.overrides = { ...manifest.pnpm.overrides, "uWebSockets.js": `link:${join(here, "shims", "uws-stub")}` };
  delete manifest.engines; // Aegis pins Node 26; its engine runs on Node 22+.
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const pnpm = pnpmFor(manifestPath);
  pnpm(["install", "--no-frozen-lockfile", "--ignore-scripts", "--filter", "@aegis/api..."], aegis);
  pnpm(["--filter", "@aegis/shared", "build"], aegis);
}

// Aegis's own pnpm version, whatever pnpm this machine has.
function pnpmFor(manifestPath) {
  const pinned = JSON.parse(readFileSync(manifestPath, "utf8")).packageManager ?? "pnpm@10";
  return (args, cwd) => run("npx", ["-y", pinned, ...args], cwd);
}

function placeOverlay() {
  rmSync(overlayDir, { recursive: true, force: true });
  cpSync(join(here, "overlay"), overlayDir, { recursive: true });
}

// Resolves #api/<path> the way Aegis's TypeScript paths do, against source.
function resolveApi(specifier) {
  const base = join(api, "src", specifier.slice("#api/".length).replace(/\.js$/, ""));
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), base]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

const NODE_BUILTINS = /^(node:)?(fs|fs\/promises|path|url|os|util|crypto|assert\/strict|perf_hooks|worker_threads|async_hooks)$/;

// Upstream modules swapped for browser versions (see overlay/).
const REPLACEMENTS = {
  "#api/bot/search/runLiveSearchInWorker": join(overlayDir, "runLiveSearchInThread.ts"),
  "#api/engine/snapshot/getEngineCodeFingerprint": join(overlayDir, "getEngineCodeFingerprint.ts"),
};

async function bundle() {
  const esbuild = require("esbuild");
  mkdirSync(dirname(outFile), { recursive: true });
  const nodeShim = join(here, "shims", "node.mjs");
  const result = await esbuild.build({
    entryPoints: [join(overlayDir, "entry.ts")],
    outfile: outFile,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    // Lower async/await so every await goes through Promise.prototype.then, which
    // the AsyncLocalStorage shim (shims/node.mjs) uses to carry scopes across awaits.
    supported: { "async-await": false, "async-generator": false, "for-await": false },
    minify: true,
    sourcemap: false,
    legalComments: "eof",
    banner: {
      js: `/*! Digimon engine: Aegis ${pin.repository} @ ${pin.commit}\n${readFileSync(join(aegis, "LICENSE"), "utf8").replaceAll("*/", "* /")}*/`,
    },
    metafile: true,
    logLevel: "warning",
    tsconfig: join(api, "tsconfig.json"),
    inject: [join(here, "shims", "globals.mjs")],
    define: { __AEGIS_COMMIT__: JSON.stringify(pin.commit) },
    nodePaths: [join(here, "node_modules")],
    external: ["@sentry/node"], // Loaded only when SENTRY_DSN is set, never in the browser.
    plugins: [
      {
        name: "commandtable-digimon",
        setup(build) {
          build.onResolve({ filter: /^#api\// }, (args) => {
            const replaced = REPLACEMENTS[args.path.replace(/\.js$/, "")];
            if (replaced && args.importer !== replaced) return { path: replaced };
            const path = resolveApi(args.path);
            return path ? { path } : undefined;
          });
          build.onResolve({ filter: NODE_BUILTINS }, () => ({ path: nodeShim }));
        },
      },
    ],
  });
  const bytes = statSync(outFile).size;
  console.log(`[digimon] wrote ${relative(process.cwd(), outFile)} (${(bytes / 1e6).toFixed(1)} MB)`);
  return result;
}

/** Replays each stall log in fixtures/ (copied off the page) and fails if one stalls again. */
function replayFixtures() {
  const dir = join(here, "fixtures");
  for (const name of readdirSync(dir).filter((file) => file.endsWith(".json")).sort()) {
    console.log(`[digimon] replaying fixtures/${name}`);
    run(process.execPath, [join(here, "replay.mjs"), join(dir, name)], here);
  }
}

async function smoke() {
  replayFixtures();
  // DIGIMON_PLAYWRIGHT lets a machine with its own Playwright install use it.
  const { chromium } = require(process.env.DIGIMON_PLAYWRIGHT ?? "playwright");
  const { createServer } = await import("node:http");
  const page = `<script type="module">
    import { playBotMatch } from "/engine.js";
    playBotMatch({ seed: 4242 }).then((r) => (window.result = r), (e) => (window.result = { crashed: String(e?.stack ?? e) }));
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
    await tab.waitForFunction(() => window.result, null, { timeout: 180_000 });
    const result = await tab.evaluate(() => window.result);
    console.log("[digimon] smoke match:", JSON.stringify(result));
    const finished = result.winnerSeat !== null && result.reason !== "stalled" && result.reason !== "unfinished";
    if (result.crashed || !finished || result.errors.length > 0 || pageErrors.length > 0) {
      console.error("[digimon] smoke match failed", pageErrors);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.close();
  }
}

function test() {
  const tsconfig = join(api, "tsconfig.commandtable.json");
  writeFileSync(
    tsconfig,
    JSON.stringify({
      extends: "./tsconfig.json",
      compilerOptions: { noEmit: true, skipLibCheck: true, types: [], typeRoots: [], rootDir: "../.." },
      files: [],
      include: ["src/__commandtable/*.ts"],
    }),
  );
  run("npx", ["tsc", "-p", tsconfig], api);
  run("npx", ["vitest", "run", "src/__commandtable/"], api);
  run(process.execPath, ["--test", join(here, "shims", "node.test.mjs")], here);
}

function copyToClient() {
  const file = `engine-${pin.commit.slice(0, 12)}.js`;
  mkdirSync(clientDir, { recursive: true });
  // Remove older engine builds but keep the folder, so a running dev server keeps serving it.
  for (const name of readdirSync(clientDir)) if (name.startsWith("engine-") && name !== file) rmSync(join(clientDir, name));
  cpSync(outFile, join(clientDir, file));
  writeFileSync(join(clientDir, "engine.json"), `${JSON.stringify({ file, commit: pin.commit })}\n`);
  console.log(`[digimon] copied the engine to ${relative(process.cwd(), join(clientDir, file))}`);
}

const fetched = fetchAegis();
if (fetched || !existsSync(join(aegis, "node_modules")) || !existsSync(join(aegis, "packages", "shared", "dist"))) install();
placeOverlay();
if (process.argv.includes("--test")) test();
await bundle();
if (process.argv.includes("--smoke")) await smoke();
if (process.argv.includes("--client")) copyToClient();
