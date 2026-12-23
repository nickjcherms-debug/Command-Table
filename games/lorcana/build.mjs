#!/usr/bin/env node
// Builds the browser Lorcana engine from the pinned tcg-engines commit.
//
//   node games/lorcana/build.mjs            fetch (if needed), install, bundle
//   node games/lorcana/build.mjs --smoke    ...play an AI-vs-AI match in Node and in Chromium
//   node games/lorcana/build.mjs --client   ...copy the bundle into client/public/lorcana/
//
// Output: games/lorcana/dist/lorcana-engine.js (ES module, gitignored). With
// --client, also client/public/lorcana/engine-<commit>-<hash>.js and engine.json (also
// gitignored). The upstream source is fetched into games/lorcana/.upstream
// (gitignored) and never committed here; upstream.json pins the exact commit.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative } from "node:path";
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

// Rule fixes to the pinned engine, applied while bundling. Each must match
// exactly once, so an upstream change here stops the build instead of being lost.
const ALTER_HAND_FIXES = [
  // A repeated card would be put back once but redrawn for every repeat.
  [
    "    for (const cardId of cardsToMulligan) {\n      if (!handCards.includes(cardId)) {",
    `    if (new Set(cardsToMulligan).size !== cardsToMulligan.length) {
      return { valid: false, error: "Each card can be put back only once", errorCode: "DUPLICATE_CARD" };
    }
$&`,
  ],
  // Comprehensive Rules 2.2.2.3 (v2.2.0): whoever altered their hand shuffles their deck.
  [
    "    const mulliganVisibility = {",
    `    if (cardsToMulligan.length > 0) framework.zones.shuffle(deckZone);

$&`,
  ],
];

// The planner that picks the AI's moves and lists a person's choices.
const PLANNER_FIXES = [
  // The top of the deck is the end of the list (getScryLookedAtCards). Planning with
  // the bottom cards was refused as illegal, and the AI conceded.
  ["  return deckCards.slice(0, amount);", "  return deckCards.slice(-amount);"],
  // Choosing 9 or more cards from a pool capped at 8 left no choice at all, so the
  // match could not go on. Keep enough cards to choose from.
  [
    `            targets: rawPool,
          }).slice(0, searchCaps.targetPool)`,
    `            targets: rawPool,
          }).slice(0, Math.max(searchCaps.targetPool, selectionContext.minSelections + 2))`,
  ],
  [
    `          targets: rawPool,
        }).slice(0, searchCaps.targetPool)`,
    `          targets: rawPool,
        }).slice(0, Math.max(searchCaps.targetPool, analysis.minSelections + 2))`,
  ],
];

const engineFixes = {
  name: "engine-fixes",
  setup(build) {
    const fix = (filter, fixes) =>
      build.onLoad({ filter }, ({ path }) => {
        let contents = readFileSync(path, "utf8");
        for (const [find, replacement] of fixes) {
          if (contents.split(find).length !== 2) throw new Error(`${basename(path)} changed upstream; review the fix for: ${find}`);
          contents = contents.replace(find, replacement);
        }
        return { contents, loader: "ts" };
      });
    fix(/[\\/]moves[\\/]setup[\\/]alter-hand\.ts$/, ALTER_HAND_FIXES);
    fix(/[\\/]automation[\\/]planner\.ts$/, PLANNER_FIXES);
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
      js: `/*! Lorcana engine: tcg-engines ${pin.repository} @ ${pin.commit}\n${readFileSync(join(workspace, "LICENSE"), "utf8").replaceAll("*/", "* /")}*/`,
    },
    logLevel: "warning",
    plugins: [engineFixes],
    // One tsconfig for every file: the deck lists sit in the Svelte simulator,
    // whose tsconfig extends a generated file the install never creates.
    tsconfig: join(packages, "lorcana-engine", "tsconfig.json"),
    alias: {
      "@tcg/lorcana-engine": join(engineSrc, "index.ts"),
      "@tcg/lorcana-cards/cards/sync": join(cardsSrc, "cards", "sync.ts"),
      "@tcg/lorcana-cards": join(cardsSrc, "index.ts"),
      "@tcg/lorcana-interaction": join(packages, "lorcana-interaction", "src", "index.ts"),
      "#lorcana-core": join(engineSrc, "core", "index.ts"),
      "#lorcana-move-adapter": join(engineSrc, "automation", "move-adapter.ts"),
      "#lorcana-automation-types": join(engineSrc, "automation", "types.ts"),
      "#lorcana-game-state-check": join(engineSrc, "runtime-moves", "state", "game-state-check.ts"),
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

// An answer that fits a question: the fewest cards from those offered, starting at a random one.
function fittingAnswer(choice, random) {
  if (choice.looked) {
    const left = new Set(choice.looked.cardIds);
    const take = (place, limit) => {
      const cardIds = place.cardIds.filter((id) => left.has(id)).slice(0, limit);
      for (const id of cardIds) left.delete(id);
      return { id: place.id, cardIds };
    };
    const { places } = choice.looked;
    const picked = places.filter((place) => !place.remainder).map((place) => take(place, place.min));
    return { places: [...picked, ...places.filter((place) => place.remainder).map((place) => take(place))] };
  }
  const picks = [];
  for (let i = 0; i < choice.min; i += 1) {
    const offered = (choice.candidates[i] ?? choice.candidates[0]).filter((id) => !picks.includes(id));
    picks.push(offered[random(offered.length)]);
  }
  return { picks };
}

// A person (seat one) who picks a seeded-random legal action, or ends the turn,
// against a bot. Checks that the person's client sees the same state as the
// server after every move and never sees the bot's hand.
function playPersonMatch(engine, decks) {
  const session = new engine.LorcanaSession({
    seed: "commandtable-person",
    decks,
    seats: [{ kind: "human" }, { kind: "bot", level: "normal" }],
  });
  let rng = 7;
  const random = (n) => ((rng = (rng * 1103515245 + 12345) % 2 ** 31), rng % n);
  let actions = 0;
  while (!session.winner() && actions < 4000) {
    const actor = session.actor();
    if (!actor) throw new Error("no actor and no winner");
    if (session.isBot(actor)) {
      if (!session.stepBot().acted) throw new Error("bot did not act");
    } else {
      const view = engine.seatView(session, actor);
      if (!view.actions) throw new Error("the person's turn has no decision");
      if (view.choices.length > 0) {
        const choice = view.choices[random(view.choices.length)];
        const answered = session.choose(actor, choice.id, fittingAnswer(choice, random), view.stateId);
        if (!answered.success) throw new Error(`the engine refused an answer it offered: ${answered.error} ${JSON.stringify(choice)}`);
        actions += 1;
        continue;
      }
      const choices = view.actions;
      // Mostly act, sometimes end the turn early, so turns keep moving.
      const pass = view.canPassTurn && (choices.length === 0 || random(4) === 0);
      if (!pass && choices.length === 0) throw new Error("the person has no legal action and cannot pass");
      if (choices.length > 0 && session.actAt(actor, 0, view.stateId - 1).success) throw new Error("an action from an older state was played");
      const result = pass ? session.passTurn(actor) : session.actAt(actor, choices[random(choices.length)].index, view.stateId);
      if (!result.success) throw new Error(`the engine rejected a listed action: ${JSON.stringify(result)}`);
    }
    actions += 1;
    const seen = engine.seatView(session, "player_one");
    if (seen.stateId !== session.server.getStateID()) throw new Error(`client out of sync: ${seen.stateId} vs ${session.server.getStateID()}`);
    if (seen.players.player_two.hand.some((card) => card.definitionId)) throw new Error("the person's view shows a card in the bot's hand");
    // The view must survive a postMessage to the client.
    structuredClone(seen);
  }
  return {
    winner: session.winner(),
    actions,
    turns: session.turn(),
    lore: { player_one: session.lore("player_one"), player_two: session.lore("player_two") },
    deckChecks: session.deckChecks,
  };
}

// A person's mulligan: any cards they pick go back once, the hand refills to
// seven, and the deck is shuffled. The engine refuses everything else.
function checkMulligan(engine, decks) {
  const session = new engine.LorcanaSession({ seed: "commandtable-mulligan", decks, seats: [{ kind: "human" }, { kind: "human" }] });
  const view = (seat) => engine.seatView(session, seat);
  const chooser = session.actor();
  if (!session.actAt(chooser, 0, view(chooser).stateId).success) throw new Error("could not choose who goes first");
  const seat = session.actor();
  const other = engine.SEATS.find((s) => s !== seat);
  const before = view(seat);
  const hand = before.players[seat].hand.map((card) => card.id);
  const picked = [hand[1], hand[4]];
  const deck = () => [...session.server.getState().ctx.zones.private.zoneCards[`deck:${seat}`]];
  const refused = (label, result) => {
    if (result.success) throw new Error(`mulligan: ${label} was accepted`);
  };
  refused("a repeated card", session.alterHand(seat, [hand[0], hand[0]], before.stateId));
  refused("a card not in hand", session.alterHand(seat, [deck()[0]], before.stateId));
  refused("an older state", session.alterHand(seat, picked, before.stateId - 1));
  refused("the other seat's turn", session.alterHand(other, [], before.stateId));
  const deckBefore = deck();
  const result = session.alterHand(seat, picked, before.stateId);
  if (!result.success) throw new Error(`mulligan refused: ${JSON.stringify(result.error)}`);
  const after = view(seat).players[seat];
  const now = after.hand.map((card) => card.id);
  if (now.length !== 7 || after.deckCount !== deckBefore.length) throw new Error(`mulligan left ${now.length} in hand, ${after.deckCount} in deck`);
  if (picked.some((id) => now.includes(id)) || hand.some((id) => !picked.includes(id) && !now.includes(id))) throw new Error("mulligan changed the wrong cards");
  const unshuffled = [...picked].reverse().concat(deckBefore.filter((id) => !now.includes(id)));
  if (deck().join() === unshuffled.join() || [...deck()].sort().join() !== unshuffled.sort().join()) throw new Error("the deck was not shuffled after the mulligan");
  refused("a second mulligan", session.alterHand(seat, [now[0]], view(seat).stateId));
  // Keeping the hand changes nothing and starts the game.
  const kept = view(other).players[other].hand.map((card) => card.id).join();
  if (!session.alterHand(other, [], view(other).stateId).success) throw new Error("keeping the hand was refused");
  if (view(other).players[other].hand.map((card) => card.id).join() !== kept) throw new Error("keeping the hand changed it");
  if (session.actor() !== seat) throw new Error("the starting player does not begin after the mulligans");
  console.log("[lorcana] mulligan: ok");
}

// Matches that used to end early (PLANNER_FIXES): the AI conceded over a scry, or a
// person with a full hand had to discard 9 or more cards and was offered nothing.
// The person here only ends their turns, so their hand grows.
function checkDeadEnds(engine) {
  const lists = engine.PREBUILT_DECKS.map((deck) => deck.cards);
  for (const n of [7, 8, 23, 24]) {
    const level = ["easy", "normal", "hard"][n % 3];
    const session = new engine.LorcanaSession({
      seed: `w${n}`,
      decks: [lists[n % lists.length], lists[(n + 1) % lists.length]],
      seats: [{ kind: "human" }, { kind: "bot", level }],
    });
    for (let step = 0; !session.winner(); step += 1) {
      if (step > 2000) throw new Error(`dead ends: match ${n} did not finish`);
      const actor = session.actor();
      if (session.isBot(actor)) {
        if (session.stepBot().conceded) throw new Error(`dead ends: the AI conceded match ${n}`);
        continue;
      }
      const { canPassTurn, choices, stateId } = engine.seatView(session, actor);
      const result = canPassTurn ? session.passTurn(actor)
        : choices[0] ? session.choose(actor, choices[0].id, fittingAnswer(choices[0], () => 0), stateId)
        : session.actAt(actor, 0, stateId);
      if (!result.success) throw new Error(`dead ends: match ${n} offered nothing to do: ${result.error}`);
    }
  }
  console.log("[lorcana] no dead ends: ok");
}

// What effects ask: the person's own cards are discarded, a looked-at card goes to the
// hand they chose it for, wrong answers are refused, and the other seat sees no question.
function checkChoices(engine) {
  const lists = engine.PREBUILT_DECKS.map((deck) => deck.cards);
  let rng = 11;
  const random = (n) => ((rng = (rng * 1103515245 + 12345) % 2 ** 31), (rng >> 8) % n);
  const seen = new Set();
  // Card copies are dealt at random, so play until each kind of question came up.
  for (let n = 0; seen.size < 3; n += 1) {
    if (n === 30) throw new Error(`choices: only ${[...seen]} came up`);
    const session = new engine.LorcanaSession({ seed: `choices-${n}`, decks: [lists[n % lists.length], lists[(n + 3) % lists.length]], seats: [{ kind: "human" }, { kind: "human" }] });
    for (let step = 0; !session.winner() && step < 1500; step += 1) {
      const seat = session.actor();
      const other = engine.SEATS.find((s) => s !== seat);
      const view = engine.seatView(session, seat);
      const choice = view.choices[0];
      if (!choice) {
        const pass = view.canPassTurn && (view.actions.length === 0 || random(5) === 0);
        if (!pass && view.actions.length === 0) throw new Error("choices: nothing to do and no question");
        const result = pass ? session.passTurn(seat) : session.actAt(seat, view.actions[random(view.actions.length)].index, view.stateId);
        if (!result.success) throw new Error(`choices: a listed action was refused: ${result.error}`);
        continue;
      }
      if (engine.seatView(session, other).choices.length > 0) throw new Error("choices: the other seat sees the question");
      const answer = fittingAnswer(choice, random);
      const refused = (label, result) => {
        if (result.success) throw new Error(`choices: ${label} was accepted`);
      };
      refused("an older state", session.choose(seat, choice.id, answer, view.stateId - 1));
      refused("the other seat's answer", session.choose(other, choice.id, answer, view.stateId));
      if (answer.picks) refused("a card not offered", session.choose(seat, choice.id, { picks: ["nope", ...answer.picks.slice(1)] }, view.stateId));
      if (answer.picks?.length > 1) refused("a repeated card", session.choose(seat, choice.id, { picks: answer.picks.map(() => answer.picks[0]) }, view.stateId));
      const result = session.choose(seat, choice.id, answer, view.stateId);
      if (!result.success) throw new Error(`choices: an offered answer was refused: ${result.error} ${JSON.stringify(choice)}`);
      const after = engine.seatView(session, seat).players[seat];
      const has = (zone, ids) => ids.every((id) => after[zone].some((card) => card.id === id));
      if (choice.kind === "discard" && !has("discard", answer.picks)) throw new Error("choices: other cards were discarded");
      const toHand = choice.looked?.places.find((place) => place.zone === "hand");
      if (toHand && !has("hand", answer.places.find((place) => place.id === toHand.id).cardIds)) throw new Error("choices: the chosen card is not in hand");
      seen.add(choice.kind);
    }
  }
  console.log("[lorcana] choices: ok");
}

async function smoke() {
  const engine = await import(pathToFileURL(outFile).href);
  const decks = [engine.PREBUILT_DECKS[0].cards, engine.PREBUILT_DECKS[2].cards];
  // The client renders card info as-is, so every field it shows must be plain text.
  for (const deck of engine.PREBUILT_DECKS) {
    for (const { cardId } of engine.resolveDeck(deck.cards).entries) {
      const info = engine.cardInfo(cardId);
      if (!info || typeof info.name !== "string" || !["string", "undefined"].includes(typeof info.text)) {
        throw new Error(`card ${cardId} in ${deck.id} has no displayable info: ${JSON.stringify(info)}`);
      }
    }
  }
  checkMulligan(engine, decks);
  checkDeadEnds(engine);
  checkChoices(engine);
  checkMatch("node bot match", engine.playBotMatch({ seed: "commandtable-smoke", decks }));
  checkMatch("node person-vs-bot match", playPersonMatch(engine, decks));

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
  // The hash keeps a cached bundle from outliving a change to the overlay or the fixes above.
  const hash = createHash("sha256").update(readFileSync(outFile)).digest("hex").slice(0, 8);
  const file = `engine-${pin.commit.slice(0, 12)}-${hash}.js`;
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
