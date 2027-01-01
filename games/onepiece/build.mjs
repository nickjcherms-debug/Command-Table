#!/usr/bin/env node
// Builds the browser One Piece engine and its card database from the pinned
// tcg-engines commit.
//
//   node games/onepiece/build.mjs            fetch (if needed), install, bundle, write the card database
//   node games/onepiece/build.mjs --smoke    ...and play AI-vs-AI matches in Node and in Chromium
//   node games/onepiece/build.mjs --client   ...and copy the engine and card database into client/public/onepiece/
//
// Output (gitignored): games/onepiece/dist/onepiece-engine.js (ES module) and
// games/onepiece/dist/onepiece-cards.json (every card: text, stats, image). The
// upstream source is fetched into games/onepiece/.upstream (gitignored) and
// never committed; upstream.json pins it.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pin = JSON.parse(readFileSync(join(here, "upstream.json"), "utf8"));
const upstream = join(here, ".upstream");
const workspace = join(upstream, "submodules", "one-piece");
const agnostic = join(upstream, "submodules", "agnostic-simulator");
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
    // Only One Piece and the shared packages its engine links to, not the other games.
    git(["sparse-checkout", "set", "submodules/one-piece", "submodules/agnostic-simulator/packages", "submodules/agnostic-simulator/patches"]);
  }
  console.log(`[onepiece] fetching tcg-engines ${pin.commit.slice(0, 12)}`);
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
  pnpmIn(join(agnostic), ["install", "--ignore-scripts", "--no-frozen-lockfile", "--filter", "@tcg/bot-core...", "--filter", "@tcg/engine-core..."]);
  pnpmIn(workspace, ["install", "--ignore-scripts", "--no-frozen-lockfile", "--filter", "@tcg/op-engine..."]);
}

function placeOverlay() {
  rmSync(overlayDir, { recursive: true, force: true });
  cpSync(join(here, "overlay"), overlayDir, { recursive: true });
}

// Upstream's @tcg/* packages export built files from dist/; bundle their
// TypeScript sources instead. Not every package exports its package.json, so
// find the package folder by walking up node_modules.
const tcgSourcePlugin = {
  name: "tcg-sources",
  setup(build) {
    build.onResolve({ filter: /^@tcg\// }, ({ path, resolveDir }) => {
      const [scope, name, ...rest] = path.split("/");
      let dir = resolveDir;
      while (!existsSync(join(dir, "node_modules", scope, name))) {
        if (dirname(dir) === dir) return undefined;
        dir = dirname(dir);
      }
      const pkgDir = realpathSync(join(dir, "node_modules", scope, name));
      const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
      const entry = pkg.exports?.[rest.length ? `./${rest.join("/")}` : "."];
      const source = [entry, entry?.types, entry?.default, rest.length ? undefined : pkg.types].find((file) => typeof file === "string" && /(?<!\.d)\.ts$/.test(file));
      return source ? { path: join(pkgDir, source) } : undefined;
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
    nodePaths: [join(enginePkg, "node_modules"), join(workspace, "node_modules")],
    plugins: [tcgSourcePlugin],
  });
  console.log(`[onepiece] wrote ${relative(process.cwd(), outFile)} (${(statSync(outFile).size / 1e6).toFixed(1)} MB)`);
}

/**
 * One record per card number, for the deck builder and card viewer. `playable`
 * is false when the engine has rules text for the card but no effects for it.
 * shortcut: `playable` can't tell a partly written card from a complete one;
 * the match itself lists cards whose effect it had to skip (view.ts `skipped`).
 */
export function buildCardDatabase(cards) {
  const stats = ["cost", "power", "counter", "life", "attribute", "traits"];
  return {
    game: "onepiece",
    cards: cards
      .filter((card) => card.cardType !== "don")
      .map((card) => {
        const text = card.i18n?.en;
        const rules = [card.effect ?? text?.effect, card.trigger].filter(Boolean).join("\n");
        return {
          id: card.id,
          name: text?.name ?? card.name ?? card.id,
          type: card.cardType,
          colors: card.color,
          ...Object.fromEntries(stats.filter((key) => card[key] !== undefined).map((key) => [key, card[key]])),
          text: rules,
          image: text?.imageUrl ?? null,
          playable: !rules || Object.keys(card.effects ?? {}).length > 0,
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}

function writeCardDatabase(engine) {
  const db = buildCardDatabase(engine.allCards());
  writeFileSync(cardsFile, JSON.stringify(db));
  const playable = db.cards.filter((card) => card.playable).length;
  console.log(`[onepiece] wrote ${relative(process.cwd(), cardsFile)}: ${db.cards.length} cards, ${playable} playable (${(statSync(cardsFile).size / 1e6).toFixed(1)} MB)`);
}

const fail = (message) => {
  throw new Error(message);
};

/** Plays a whole match through the table's session API. People take their first listed action, or a random legal answer. */
export function playMatch(engine, { seed, decks, seats, maxSteps = 4000 }) {
  const session = new engine.OnePieceSession({ seed, decks, seats });
  let steps = 0;
  let n = 0;
  const pick = (count) => (n = (n * 1103515245 + 12345) & 0x7fffffff) % count;
  while (!session.ended() && steps++ < maxSteps) {
    const actor = session.actor() ?? fail(`no seat can act and the game has not ended (step ${steps})`);
    if (session.isBot(actor)) {
      const step = session.stepBot();
      if (!step.acted) fail(`bot: ${step.error}`);
      continue;
    }
    const view = structuredClone(engine.seatView(session, actor));
    const other = engine.SEATS.find((seat) => seat !== actor);
    if (view.players[other].hand.some((card) => card.cardId || card.id)) fail("the other hand is visible");
    if ([...view.players[other].life, ...view.players[actor].life].length && view.players[actor].hand.some((card) => !card.cardId)) fail("the seat can't see its own hand");
    let result;
    if (view.prompt) {
      const { options, min, max, kind } = view.prompt;
      const cards = ["selectCards", "selectTargets", "orderCards", "costPayment"].includes(kind);
      const count = kind === "orderCards" ? options.length : Math.min(options.length, Math.max(min, Math.min(max, 1)));
      result = session.answer(actor, cards ? { selectedIds: options.slice(0, count).map((option) => option.id) } : { optionId: options[pick(options.length)]?.id }, view.stateId);
    } else {
      if (view.actions.length === 0) fail("the person must act but has no actions");
      result = session.actAt(actor, pick(view.actions.length), view.stateId);
    }
    if (!result.success) fail(`person: ${result.error} (${JSON.stringify(view.prompt ?? view.phase)})`);
  }
  const final = engine.seatView(session, "player_one");
  if (!final.ended || !final.winner) fail(`the match ended without a winner after ${steps} steps`);
  return { winner: final.winner, reason: final.endReason, turns: final.turn, steps, skipped: final.skipped };
}

/** The rules the first, built-in One Piece engine got wrong, checked on the real session. */
export function checkRules(engine) {
  const session = new engine.OnePieceSession({ seed: "commandtable-rules", decks: ["ST01", "ST01"], seats: [{ kind: "human" }, { kind: "human" }] });
  const view = (seat) => engine.seatView(session, seat);
  const act = (kind, match = () => true) => {
    const seat = session.actor();
    const v = view(seat);
    const action = v.actions.find((a) => a.kind === kind && match(a)) ?? fail(`no ${kind} for ${seat} in ${v.phase}: ${v.actions.map((a) => a.kind)}`);
    const result = session.actAt(seat, action.index, v.stateId);
    if (!result.success) fail(`${kind}: ${result.error}`);
    return seat;
  };
  while (view(session.actor()).actions[0].kind === "chooseJoKenPo") act("chooseJoKenPo", (a) => a.label.includes(session.actor() === "player_one" ? "rock" : "scissors"));
  const first = act("chooseFirstPlayer", (a) => a.targetId === "player_one");
  const second = engine.SEATS.find((seat) => seat !== first);
  while (view(session.actor()).status === "setup") act(view(session.actor()).actions.some((a) => a.kind === "keepHand") ? "keepHand" : "startGame");

  // 5-2-1-6, 5-2-1-7, 6-3-1, 6-4: five cards, Life from the Leader, no first draw, one DON!!.
  let me = view(first).players[first];
  if (me.handCount !== 5 || me.life.length !== 5 || me.don.active !== 1) fail(`setup: ${JSON.stringify([me.handCount, me.life.length, me.don])}`);
  // 6-5-6-1: neither player can battle on their first turn.
  if (view(first).actions.some((a) => a.kind === "declareAttack")) fail("the first player can attack on turn 1");
  act("attachDon", (a) => a.sourceId === me.leader.id);
  if (view(second).cues.at(-1)?.kind !== "resource") fail("giving DON!! left no cue for the table's effects");
  const boosted = view(first).players[first].leader.power;
  act("endTurn");
  if (view(second).actions.some((a) => a.kind === "declareAttack")) fail("the second player can attack on their first turn");
  // 6-5-5-2: given DON!! adds power only during its owner's turn.
  me = view(first).players[first];
  if (boosted !== 6000 || me.leader.power !== 5000 || me.leader.attachedDon !== 1) fail(`given DON!!: ${boosted} on their turn, ${me.leader.power} on the opponent's`);
  // An action from an older table, and the other seat's turn, are refused.
  if (session.actAt(second, 0, session.stateId - 1).success || session.actAt(first, 0, session.stateId).success) fail("a stale or out-of-turn action was accepted");
  console.log("[onepiece] rules: ok");
}

/** A bot decides on a table where the cards it can't see are shuffled: same counts, its own hand untouched. */
export function checkFairness(engine) {
  const session = new engine.OnePieceSession({ seed: "commandtable-fair", decks: ["red-aggro", "blue-control"], seats: [{ kind: "bot", level: "hard" }, { kind: "bot", level: "hard" }] });
  while (session.state.turnNumber < 4) if (!session.stepBot().acted) fail("bot stopped");
  const names = (state, ids) => ids.map((id) => state.cards[id].cardId);
  const { south, north } = session.state.players;
  const known = engine.hideFrom(session.state, "north", Math.random);
  if (names(known, north.hand).join() !== names(session.state, north.hand).join()) fail("the bot's own hand changed");
  if (names(known, south.deck).join() === names(session.state, south.deck).join()) fail("the bot still sees the other deck in order");
  const all = (state) => names(state, [...south.hand, ...south.deck, ...south.life]).sort().join();
  if (all(known) !== all(session.state)) fail("hiding cards changed which cards exist");
  console.log("[onepiece] bots can't see hidden cards: ok");
}

const PASTED = "Leader: ST01-001\n" + [2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `4x ST01-${String(n).padStart(3, "0")}`).join("\n") + "\n" + [11, 12, 13, 14, 15, 16, 17].map((n) => `2 ST01-0${n} name`).join("\n");

export function checkDecks(engine) {
  const good = engine.checkDeck(PASTED);
  if (!good.ok || good.cards !== 50 || good.leaderId !== "ST01-001") fail(`the pasted starter failed: ${JSON.stringify(good)}`);
  if (engine.checkDeck(PASTED.replace("4x ST01-002", "5x ST01-002")).ok) fail("five copies and 51 cards passed");
  if (engine.checkDeck(PASTED.replace("4x ST01-002", "4x OP01-060")).ok) fail("an off-color card passed");
  if (engine.checkDeck(`${PASTED}\nhello`).ok) fail("an unreadable line passed");
  if (engine.checkDeck(`${PASTED}\n1x ST02-001`).ok) fail("two leaders passed");
  console.log("[onepiece] deck checks: ok");
}

const REPEATABLE = "Leader: OP01-031\n4 OP10-030\n" + ["OP01-032", "OP01-033", "OP01-034", "OP01-036", "OP01-037", "OP01-038", "OP01-039", "OP01-041", "OP01-043", "OP01-044", "OP01-045"].map((id) => `4 ${id}`).join("\n") + "\n2 OP01-046";

const bot = (level) => ({ kind: "bot", level });

async function smoke(engine) {
  checkRules(engine);
  checkFairness(engine);
  checkDecks(engine);
  const report = (label, options) => console.log(`[onepiece] ${label}:`, JSON.stringify(playMatch(engine, options)));
  report("hard vs normal", { seed: "smoke-1", decks: ["red-aggro", "blue-control"], seats: [bot("hard"), bot("normal")] });
  report("easy vs hard", { seed: "smoke-2", decks: ["purple-ramp", "black-removal"], seats: [bot("easy"), bot("hard")] });
  // OP10-030's ability is free and unlimited: a bot must still end its turn.
  report("a free repeatable ability", { seed: "smoke-5", decks: [REPEATABLE, REPEATABLE], seats: [bot("hard"), bot("normal")], maxSteps: 1000 });
  report("person vs AI, pasted deck", { seed: "smoke-3", decks: [PASTED, "green-midrange"], seats: [{ kind: "human" }, bot("normal")] });
  report("two people", { seed: "smoke-4", decks: ["yellow-trigger", "red-aggro"], seats: [{ kind: "human" }, { kind: "human" }] });

  const { chromium } = require(process.env.ONEPIECE_PLAYWRIGHT ?? "playwright");
  const { createServer } = await import("node:http");
  const page = `<script type="module">
    import * as engine from "/engine.js";
    const fail = (message) => { throw new Error(message); };
    ${playMatch.toString()}
    try { window.result = playMatch(engine, ${JSON.stringify({ seed: "smoke-1", decks: ["red-aggro", "blue-control"], seats: [bot("hard"), bot("normal")] })}); }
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
    // The match runs while the page loads, so don't wait for the load event.
    await tab.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "commit" });
    await tab.waitForFunction(() => window.result, null, { timeout: 420_000 });
    const result = await tab.evaluate(() => window.result);
    console.log("[onepiece] chromium:", JSON.stringify(result));
    if (result.crashed) fail(result.crashed);
  } finally {
    await browser.close();
    server.close();
  }
}

function copyToClient() {
  mkdirSync(clientDir, { recursive: true });
  // The hash keeps a cached file from outliving a change to the overlay.
  const named = (name, path, ext) => `${name}-${pin.commit.slice(0, 12)}-${createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 8)}.${ext}`;
  const file = named("engine", outFile, "js");
  const cards = named("rules-cards", cardsFile, "json");
  cpSync(outFile, join(clientDir, file));
  cpSync(cardsFile, join(clientDir, cards));
  writeFileSync(join(clientDir, "rules-engine.json"), `${JSON.stringify({ file, cards, commit: pin.commit })}\n`);
  console.log(`[onepiece] copied to client/public/onepiece/${file} and ${cards}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = new Set(process.argv.slice(2));
  const fetched = fetchUpstream();
  if (fetched || !existsSync(join(enginePkg, "node_modules"))) install();
  placeOverlay();
  await bundle();
  const engine = await import(pathToFileURL(outFile).href);
  writeCardDatabase(engine);
  if (args.has("--smoke")) await smoke(engine);
  if (args.has("--client")) copyToClient();
}
