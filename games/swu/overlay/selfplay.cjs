// AI-vs-AI Star Wars: Unlimited match on Karabast's forceteki engine, run in
// Node against the pinned build (games/swu/build.mjs puts this file at
// <forceteki>/commandtable/selfplay.cjs). Decks are built at random from the
// implemented cards, and both seats answer every prompt at random through the
// same calls the Karabast client makes (menuButton, cardClicked, ...).
// shortcut: random play only; a real bot comes with the table stage.
"use strict";

// Static paths, so a bundler can follow them too (this file sits at <forceteki>/commandtable/).
const { Game } = require("../build/server/game/core/Game.js");
const { Deck } = require("../build/server/utils/deck/Deck.js");
const { cards: implementedCards } = require("../build/server/game/cards/Index.js");
const Settings = require("../build/server/Settings.js");

/** Small seeded PRNG (mulberry32) so a seed replays the same decks and choices. */
function rng(seedText) {
  let a = [...seedText].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703);
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, pick: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
}

/** Every card record by set code, read through the getter. */
async function loadCards(getter) {
  const out = [];
  for (const [setCode] of getter.setCodeMap) {
    const data = await getter.getCardBySetCodeAsync(setCode);
    out.push({ setCode, data });
  }
  return out;
}

const playable = (data) => implementedCards.has(data.id) || !(data.text || data.deployBox || data.epicAction || data.pilotText || (data.keywords ?? []).length);

/** A 50-card Premier deck: one leader (the given one, or at random) and a base, three copies at most, cards from their aspects. */
function randomDeck(all, random, name, leaderSetCode) {
  const leaders = all.filter((c) => c.data.types.includes("leader") && implementedCards.has(c.data.id));
  const bases = all.filter((c) => c.data.types.includes("base") && playable(c.data));
  const leader = (leaderSetCode && leaders.find((c) => c.setCode === leaderSetCode)) || random.pick(leaders);
  const base = random.pick(bases);
  const aspects = new Set([...leader.data.aspects, ...base.data.aspects]);
  const seen = new Set();
  const pool = all.filter((c) => {
    const t = c.data.types;
    if (t.includes("leader") || t.includes("base") || t.includes("token")) return false;
    if (!(t.includes("unit") || t.includes("event") || t.includes("upgrade"))) return false;
    if (!playable(c.data) || !c.data.aspects.every((a) => aspects.has(a))) return false;
    if (seen.has(c.data.id)) return false; // one printing per card
    seen.add(c.data.id);
    return true;
  });
  if (pool.length < 17) throw new Error(`only ${pool.length} cards fit ${leader.data.title}`);
  const counts = new Map();
  let total = 0;
  while (total < 50) {
    const card = random.pick(pool);
    const n = counts.get(card.setCode) ?? 0;
    if (n >= 3) continue;
    counts.set(card.setCode, n + 1);
    total += 1;
  }
  return {
    metadata: { name, author: "CommandTable" },
    leader: { id: leader.setCode, count: 1 },
    base: { id: base.setCode, count: 1 },
    deck: [...counts].map(([id, count]) => ({ id, count })),
    sideboard: [],
  };
}

// Timers never fire: the match runs untimed, step by step.
const idleScheduler = {
  setTimeout: () => ({ cancel() {} }),
  setInterval: () => ({ cancel() {} }),
  now: () => Date.now(),
  currentDate: () => new Date(),
};

const quietRouter = {
  id: "commandtable-selfplay",
  handleError(_game, error) {
    throw error;
  },
  handleSerializationFailure() {},
  handleGameEnd() {},
};

/** The prompt a seat must answer, or null while it waits. */
function openPrompt(player) {
  const prompt = player.currentPrompt();
  const selectable = player.selectableCards ?? [];
  const buttons = (prompt.buttons ?? []).filter((b) => !b.disabled);
  // Simultaneous choices (both players mulligan, pick resources) leave the player who
  // already answered a lone Cancel while they wait; that seat isn't being asked anything.
  const answering = buttons.filter((b) => b.arg !== "cancel");
  const actionable =
    answering.length > 0 ||
    selectable.length > 0 ||
    (prompt.displayCards ?? []).length > 0 ||
    (prompt.dropdownListOptions ?? []).length > 0 ||
    prompt.selectNumber ||
    prompt.distributeAmongTargets;
  return actionable ? { prompt, selectable, buttons } : null;
}

/** One random answer; returns a label for the log. */
function answer(game, player, { prompt, selectable, buttons }, random) {
  const id = player.id;
  if (prompt.distributeAmongTargets) {
    const d = prompt.distributeAmongTargets;
    // Hand out the amount one point at a time to random targets, never past a unit's
    // remaining HP (the rules for indirect damage) or the prompt's target limit.
    const given = new Map();
    const room = (card) => (d.isIndirectDamage && Number.isFinite(card.remainingHp) ? card.remainingHp : Infinity);
    const total = d.canDistributeLess && random.chance(0.2) ? Math.floor(random.next() * d.amount) : d.amount;
    for (let n = 0; n < total; n++) {
      const open = selectable.filter((card) => (given.get(card) ?? 0) < room(card) && (given.has(card) || !d.maxTargets || given.size < d.maxTargets));
      if (open.length === 0) break;
      const card = random.pick(open);
      given.set(card, (given.get(card) ?? 0) + 1);
    }
    const valueDistribution = [...given].map(([card, amount]) => ({ uuid: card.uuid, amount }));
    game.statefulPromptResults(id, { type: d.type, valueDistribution }, prompt.promptUuid);
    return `distribute ${d.amount}`;
  }
  if (prompt.selectNumber) {
    const { min, max } = prompt.selectNumber;
    const n = min + Math.floor(random.next() * (max - min + 1));
    game.menuButton(id, String(n), prompt.promptUuid);
    return `number ${n}`;
  }
  if ((prompt.dropdownListOptions ?? []).length > 0) {
    const option = random.pick(prompt.dropdownListOptions);
    game.menuButton(id, option, prompt.promptUuid);
    return `option ${option}`;
  }
  const displayCards = prompt.displayCards ?? [];
  if (displayCards.length > 0) {
    // A card list shown in the prompt (look at the top of a deck, choose from a reveal):
    // board cards can't be clicked; cards are chosen by menu command or per-card button.
    const choosable = displayCards.filter((c) => c.selectionState === "selectable" || c.selectionState === "selected");
    const perCard = prompt.perCardButtons ?? [];
    // Prompts with per-card buttons take only those (and their own buttons), never a bare card pick.
    if (perCard.length > 0 && (buttons.length === 0 || random.chance(0.8))) {
      const card = random.pick(displayCards.filter((c) => c.selectionState !== "viewOnly").length ? displayCards.filter((c) => c.selectionState !== "viewOnly") : displayCards);
      const button = random.pick(perCard);
      game.perCardMenuButton(id, button.arg, card.cardUuid, prompt.promptUuid, button.method);
      return `per-card ${button.text}`;
    }
    if (perCard.length === 0 && choosable.length > 0 && (buttons.length === 0 || random.chance(0.6))) {
      const card = random.pick(choosable);
      game.menuButton(id, card.cardUuid, prompt.promptUuid);
      return "display card";
    }
    if (buttons.length > 0) {
      const button = random.pick(buttons);
      game.menuButton(id, button.arg, button.uuid ?? prompt.promptUuid, button.method);
      return `button ${button.text}`;
    }
    throw new Error(`no way to answer a card display: ${JSON.stringify(prompt).slice(0, 300)}`);
  }
  // Lean to cards so units get played and attack; buttons (Pass, Done) end steps.
  if (selectable.length > 0 && (buttons.length === 0 || random.chance(0.7))) {
    const card = random.pick(selectable);
    game.cardClicked(id, card.uuid);
    return `card ${card.title ?? card.name}`;
  }
  if (buttons.length > 0) {
    const button = random.pick(buttons);
    game.menuButton(id, button.arg, button.uuid ?? prompt.promptUuid, button.method);
    return `button ${button.text}`;
  }
  throw new Error(`no way to answer: ${JSON.stringify(prompt).slice(0, 300)}`);
}

/** Plays one match; `getter` is any forceteki CardDataGetter (a local folder in Node, in memory in a browser). */
async function playMatch({ seed, getter, maxSteps = 20000, log = false }) {
  const random = rng(seed);
  const all = await loadCards(getter);
  const users = [
    Settings.getUserWithDefaultsSet({ id: "p1", username: "Bot One" }),
    Settings.getUserWithDefaultsSet({ id: "p2", username: "Bot Two" }),
  ];
  const game = new Game(
    { id: `selfplay-${seed}`, name: "selfplay", owner: "p1", saveGameId: seed, players: users, cardDataGetter: getter, pushUpdate: () => true, scheduler: idleScheduler, useActionTimer: false, undoMode: "disabled" },
    { router: quietRouter },
  );
  const decks = [randomDeck(all, random, "Bot One"), randomDeck(all, random, "Bot Two")];
  game.selectDeck("p1", new Deck(decks[0], getter));
  game.selectDeck("p2", new Deck(decks[1], getter));
  game.setRandomSeed(seed); // shuffles and coin flips replay with the seed
  await game.initialiseAsync();

  let steps = 0;
  let stalls = 0;
  while (!game.finishedAt && steps < maxSteps) {
    const players = [game.getPlayerById("p1"), game.getPlayerById("p2")];
    const turn = players.map((p) => ({ p, open: openPrompt(p) })).filter((x) => x.open);
    if (turn.length === 0) throw new Error(`no seat has a prompt (round ${game.roundNumber}, ${game.currentPhase})`);
    const { p, open } = random.pick(turn);
    const before = JSON.stringify(p.currentPrompt());
    const label = answer(game, p, open, random);
    game.continue();
    steps += 1;
    if (log) console.log(`${steps} ${p.id}: ${label}`);
    stalls = JSON.stringify(p.currentPrompt()) === before && !game.finishedAt ? stalls + 1 : 0;
    if (stalls > 500) throw new Error(`stuck on: ${before.slice(0, 300)}`);
  }
  return {
    seed,
    leaders: decks.map((d) => d.leader.id),
    winner: game.winnerNames?.[0] ?? null,
    ended: Boolean(game.finishedAt),
    reason: game.gameEndReason ?? null,
    rounds: game.roundNumber,
    steps,
  };
}

module.exports = { playMatch, randomDeck, rng, loadCards, openPrompt, answer };

if (require.main === module) {
  const path = require("path");
  const { LocalFolderCardDataGetter } = require("../build/server/utils/cardData/LocalFolderCardDataGetter.js");
  const [seed = "commandtable-smoke-1", cardsDir = path.join(__dirname, "..", "test", "json")] = process.argv.slice(2);
  LocalFolderCardDataGetter.createAsync(cardsDir, true)
    .then((getter) => playMatch({ seed, getter, log: process.env.SELFPLAY_LOG === "1" }))
    .then((result) => {
      console.log(JSON.stringify(result));
      // A random seat could stumble into conceding; only a win by the game (rules or a card) counts.
      if (!result.ended || !result.winner || ["concede", "playerLeft", "timeout"].includes(result.reason)) process.exit(1);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
