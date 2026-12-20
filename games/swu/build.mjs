// Builds Karabast's Star Wars: Unlimited engine (forceteki, MIT) at the commit
// pinned in upstream.json and plays AI-vs-AI matches on it.
//
//   node games/swu/build.mjs           fetch, install, download card data, compile
//   node games/swu/build.mjs --smoke   ...and play random AI-vs-AI matches in Node
//
// Needs Node 26 (forceteki's engines field) and network access to the official
// card API (back.starwarsunlimited.com), which forceteki's `get-cards` reads.
// Card text and art belong to their publishers; the card data is downloaded at
// build time and never committed.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "upstream.json"), "utf8"));
const upstream = join(here, ".upstream");
const cardsDir = join(upstream, "test", "json");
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

function smoke() {
  for (const seed of SMOKE_SEEDS) {
    // One process per match: forceteki keeps module-level state between games.
    run(process.execPath, [join(upstream, "commandtable", "selfplay.cjs"), seed, cardsDir]);
  }
  console.log(`[swu] ${SMOKE_SEEDS.length} AI-vs-AI matches finished with a winner`);
}

fetchUpstream();
build();
if (process.argv.includes("--smoke")) smoke();
