#!/usr/bin/env node
// Builds the browser One Piece engine and its card database from the pinned
// tcg-engines commit.
//
//   node games/onepiece/build.mjs            fetch (if needed), install, bundle, write the card database
//   node games/onepiece/build.mjs --smoke    ...and play AI-vs-AI and person-vs-AI matches in Node, and one in Chromium
//   node games/onepiece/build.mjs --client   ...and copy the engine and card database into client/public/onepiece/
//
// Output (gitignored): games/onepiece/dist/onepiece-engine.js (ES module) and
// games/onepiece/dist/onepiece-cards.json. The upstream source is fetched into
// games/onepiece/.upstream (gitignored) and never committed; upstream.json pins it.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "upstream.json"), "utf8"));
const upstream = join(here, ".upstream");
const workspace = join(upstream, "submodules", "one-piece");
const enginePkg = join(workspace, "packages", "engine");
const overlayDir = join(enginePkg, "__commandtable");
const outFile = join(here, "dist", "onepiece-engine.js");
const cardsFile = join(here, "dist", "onepiece-cards.json");
const clientDir = join(here, "..", "..", "client", "public", "onepiece");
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
    // Only One Piece and the shared packages it links, not the other games.
    git([
      "sparse-checkout",
      "set",
      "submodules/one-piece",
      "submodules/agnostic-simulator/packages/card-model",
      "submodules/agnostic-simulator/packages/engine-core",
      "submodules/agnostic-simulator/packages/bot-core",
      "submodules/agnostic-simulator/packages/protocol",
    ]);
  }
  console.log(`[onepiece] fetching tcg-engines ${pin.commit.slice(0, 12)}`);
  run("git", ["-C", upstream, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", pin.commit]);
  run("git", ["-C", upstream, "checkout", "-q", "--force", "FETCH_HEAD"]);
  run("git", ["-C", upstream, "clean", "-q", "-fdx", "-e", "node_modules"]);
  return true;
}

function install() {
  const pinned = JSON.parse(readFileSync(join(workspace, "package.json"), "utf8")).packageManager ?? "pnpm@10";
  run("npx", ["-y", pinned, "install", "--ignore-scripts", "--no-frozen-lockfile", "--filter", "@tcg/op-engine..."], workspace);
  // The linked shared packages (engine-core, bot-core, protocol) resolve their
  // few dependencies (mutative, zod) from this folder's own install.
}

function placeOverlay() {
  rmSync(overlayDir, { recursive: true, force: true });
  cpSync(join(here, "overlay"), overlayDir, { recursive: true });
}

/** The folder of a package as Node would find it from `from` (its exports may hide package.json). */
function findPackageDir(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dirname(dir) === dir) throw new Error(`Cannot find ${name} from ${from}`);
  }
}

// Upstream's @tcg/* packages export built files from dist/, which the install
// never builds; bundle their TypeScript sources (each export's "types" entry,
// else the package's "types" field).
const tcgSourcePlugin = {
  name: "tcg-sources",
  setup(build) {
    build.onResolve({ filter: /^@tcg\// }, ({ path, resolveDir }) => {
      const [scope, name, ...rest] = path.split("/");
      const pkgDir = findPackageDir(`${scope}/${name}`, resolveDir);
      const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
      const exportsMap = pkg.exports ?? {};
      const entry = exportsMap[rest.length ? `./${rest.join("/")}` : "."];
      const typed = typeof entry === "object" ? (entry?.types ?? entry?.default) : undefined;
      const target = typed && typed.endsWith(".ts") ? typed : !rest.length && pkg.types?.endsWith(".ts") ? pkg.types : rest.length ? `src/${rest.join("/")}.ts` : "src/index.ts";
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
      js: `/*! One Piece engine: tcg-engines ${pin.repository} @ ${pin.commit}\n${readFileSync(join(upstream, "LICENSE"), "utf8").replaceAll("*/", "* /")}*/`,
    },
    logLevel: "warning",
    tsconfig: join(enginePkg, "tsconfig.json"),
    nodePaths: [join(enginePkg, "node_modules"), join(workspace, "node_modules"), join(here, "node_modules")],
    plugins: [tcgSourcePlugin],
  });
  console.log(`[onepiece] wrote ${relative(process.cwd(), outFile)} (${(statSync(outFile).size / 1e6).toFixed(1)} MB)`);
}

function writeCardDatabase(engine) {
  const db = { game: "onepiece", source: `tcg-engines ${pin.commit}`, cards: engine.cardDatabase() };
  writeFileSync(cardsFile, JSON.stringify(db));
  const playable = db.cards.filter((c) => c.playable).length;
  console.log(`[onepiece] wrote ${relative(process.cwd(), cardsFile)}: ${db.cards.length} cards, ${playable} playable (${(statSync(cardsFile).size / 1e6).toFixed(1)} MB)`);
}

/**
 * A person against the AI through the table's session API: the person always
 * takes their first listed action (answering prompts with their first valid
 * choice). Checks the seat view hides the other hand, offers actions exactly
 * when the engine waits on the person, and survives postMessage.
 */
export function checkSeatSession(engine, seed, decks) {
  let fullAreaPrompts = 0;
  const session = new engine.OnePieceSession({ seed, decks, seats: [{ kind: "human" }, { kind: "bot", level: "normal" }] });
  let steps = 0;
  while (!session.ended() && steps++ < 3000) {
    const actor = session.actor();
    if (!actor) throw new Error("no seat can act and the game has not ended");
    if (session.isBot(actor)) {
      const step = session.stepBot();
      if (step.error) throw new Error(`bot: ${step.error}`);
      continue;
    }
    const view = structuredClone(engine.seatView(session, actor));
    if (view.actions.length === 0 && !view.prompt) throw new Error("the person must act but has no actions");
    if (view.players[actor === "south" ? "north" : "south"].hand.some((card) => !card.hidden || card.cardId !== null)) throw new Error("the opponent's hand is visible");
    if (view.prompt && /trash/i.test(`${view.prompt.label} ${view.prompt.details}`) && view.players[actor].characters.every((card) => card !== null)) fullAreaPrompts += 1;
    const result = view.prompt ? session.answer(actor, view.stateId, engine.firstAnswer(view.prompt)) : session.actAt(actor, firstUsefulAction(view), view.stateId);
    if (!result.success) throw new Error(`person: ${result.error}`);
  }
  const final = engine.seatView(session, "south");
  const summary = { winner: final.winner ?? null, reason: final.finishReason, steps, fullAreaPrompts };
  console.log("[onepiece] person vs AI session:", JSON.stringify(summary));
  if (!final.ended || !final.winner) throw new Error(`the session game ended without a winner (${final.finishReason})`);
  return summary;
}

// Prefer attacking and playing over ending the turn, so the smoke game finishes.
function firstUsefulAction(view) {
  const order = ["declareAttack", "playCard", "attachDon"];
  for (const type of order) {
    const index = view.actions.findIndex((action) => action.type === type);
    if (index >= 0) return view.actions[index].index;
  }
  return view.actions[0].index;
}

/**
 * A person who only plays Characters fills all five slots; the next Character
 * play must ask which one to trash, and answering it completes the play.
 */
export function checkFullCharacterArea(engine) {
  const session = new engine.OnePieceSession({ seed: "full-1", decks: ["ST01", "blue-control"], seats: [{ kind: "human" }, { kind: "bot", level: "easy" }] });
  for (let n = 0; n < 2000 && !session.ended(); n++) {
    const actor = session.actor();
    if (!actor) break;
    if (session.isBot(actor)) {
      session.stepBot();
      continue;
    }
    const view = engine.seatView(session, actor);
    const full = view.players.south.characters.every((card) => card !== null);
    if (view.prompt && full && /trash/i.test(`${view.prompt.label} ${view.prompt.details}`)) {
      const trashBefore = view.players.south.trash.length;
      const result = session.answer(actor, view.stateId, engine.firstAnswer(view.prompt));
      const after = engine.seatView(session, "south");
      if (!result.success || after.players.south.trash.length !== trashBefore + 1 || !after.players.south.characters.every((card) => card !== null)) {
        throw new Error(`full Character area: the trash answer did not complete the play (${result.error ?? "state unchanged"})`);
      }
      console.log("[onepiece] full Character area: the play asked which Character to trash and completed");
      return;
    }
    if (view.prompt) {
      session.answer(actor, view.stateId, engine.firstAnswer(view.prompt));
      continue;
    }
    const play = view.actions.find((action) => action.type === "playCard") ?? view.actions.find((action) => action.type === "endTurn") ?? view.actions[0];
    const result = session.actAt(actor, play.index, view.stateId);
    if (!result.success) throw new Error(`full Character area: ${play.label} was refused (${result.error})`);
  }
  throw new Error("full Character area: the game never asked which Character to trash");
}

/**
 * Random decks: every color and the most common traits roll a deck the
 * engine's validator accepts, and two random decks finish a bot match.
 */
export function checkRandomDecks(engine) {
  const { colors, traits } = engine.randomDeckThemes();
  const choices = [{}, ...colors.map((color) => ({ color })), ...traits.slice(0, 8).map((trait) => ({ trait }))];
  const failed = [];
  for (const choice of choices) {
    for (let i = 0; i < 3; i++) {
      const { deck, check } = engine.randomDeck({ ...choice, seed: `smoke-${i}` });
      if (!check.valid) failed.push(`${JSON.stringify(choice)}: ${[...check.issues, ...check.unplayable].join("; ")}`);
      else if (deck.cards.reduce((sum, card) => sum + card.count, 0) !== 50) failed.push(`${JSON.stringify(choice)}: not 50 cards`);
    }
  }
  console.log(`[onepiece] random decks: ${choices.length * 3 - failed.length}/${choices.length * 3} valid (${colors.length} colors, traits: ${traits.slice(0, 8).join(", ")})`);
  if (failed.length) throw new Error(`random decks failed:\n${failed.join("\n")}`);
  const a = engine.randomDeck({ seed: "smoke-match-a" }).deck;
  const b = engine.randomDeck({ seed: "smoke-match-b" }).deck;
  checkMatch("random-deck bot match", engine.playBotMatch({ seed: "commandtable-random", decks: [a, b] }));
}

function checkMatch(label, result) {
  console.log(`[onepiece] ${label}:`, JSON.stringify(result));
  if (result.crashed || result.error) throw new Error(`${label} failed: ${result.crashed ?? result.error}`);
  if (!result.winner) throw new Error(`${label}: the match ended without a winner (${result.termination})`);
}

async function smoke(engine) {
  const ids = engine.PREBUILT_DECKS.map((deck) => deck.id);
  for (const [i, seed] of ["commandtable-smoke-1", "commandtable-smoke-2"].entries()) {
    checkMatch(`node bot match ${i + 1}`, engine.playBotMatch({ seed, decks: [ids[i % ids.length], ids[(i + 1) % ids.length]] }));
  }
  checkSeatSession(engine, "commandtable-smoke-session", [ids[0], ids[1 % ids.length]]);
  checkRandomDecks(engine);
  checkFullCharacterArea(engine);
  const { chromium } = require(process.env.ONEPIECE_PLAYWRIGHT ?? "playwright");
  const { createServer } = await import("node:http");
  const page = `<script type="module">
    import { playBotMatch, PREBUILT_DECKS } from "/engine.js";
    try { window.result = playBotMatch({ seed: "commandtable-smoke-1", decks: [PREBUILT_DECKS[0].id, PREBUILT_DECKS[1 % PREBUILT_DECKS.length].id] }); }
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
    await tab.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "commit" });
    await tab.waitForFunction(() => window.result, null, { timeout: 300_000 });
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
  const tag = pin.commit.slice(0, 12);
  const file = `engine-${tag}.js`;
  const cards = `cards-${tag}.json`;
  cpSync(outFile, join(clientDir, file));
  cpSync(cardsFile, join(clientDir, cards));
  writeFileSync(join(clientDir, "engine.json"), `${JSON.stringify({ file, cards, commit: pin.commit })}\n`);
  console.log(`[onepiece] copied to client/public/onepiece/${file} and ${cards}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = new Set(process.argv.slice(2));
  const fetched = fetchUpstream();
  if (fetched || !existsSync(join(workspace, "node_modules"))) install();
  placeOverlay();
  await bundle();
  const engine = await import(pathToFileURL(outFile).href);
  writeCardDatabase(engine);
  if (args.has("--smoke")) await smoke(engine);
  if (args.has("--client")) copyToClient();
}
