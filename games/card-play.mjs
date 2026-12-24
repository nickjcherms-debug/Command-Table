// The nightly card play check for the six non-Magic games: plays one card in
// seeded AI-vs-AI matches through each game's own engine and reports
// pass / fail / look / infra. It only drives and observes the engines.
//
//   node games/card-play.mjs --cards tonight.json --out results.jsonl [--snapshots dir]
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));

/** Copies of the card under test: the most these games' deck rules allow. */
export const COPIES = 4;

const result = (adapter, card, fields) => ({ game: adapter.game, card, level: null, error: null, seed: null, snapshot: null, ...fields });

/**
 * Play `card` with `adapter` for `seeds` seeds. Each watched match has a control
 * match on the same seed with the unmodified deck, so an engine that trips on
 * its own is reported as `infra`, not blamed on the card.
 */
export async function playCard(adapter, card, { seeds = 6 } = {}) {
  let engine;
  try {
    engine = await adapter.load();
  } catch (e) {
    return result(adapter, card, { status: "infra", error: `engine did not load: ${e.message ?? e}` });
  }
  // Finding the card or building its test deck is setup, not play: a problem there needs a look.
  let id, decks, filler;
  try {
    id = adapter.cardId(engine, card);
    if (!id) return result(adapter, card, { status: "look", error: "not in engine" });
    decks = adapter.deckFor(engine, id);
    filler = adapter.fillerDeck(engine, id);
  } catch (e) {
    return result(adapter, card, { status: "look", error: String(e?.message ?? e) });
  }

  let played = null;
  let snapshot = null;
  for (let i = 1; i <= seeds; i++) {
    const seed = `card-play-${i}`;
    const watched = attempt(() => adapter.match(engine, { seed, decks, watch: id }));
    if (!watched.ok || !watched.value.winner) {
      const control = attempt(() => adapter.match(engine, { seed, decks: filler }));
      const error = watched.ok ? "match stalled without a winner" : watched.error;
      if (!control.ok || !control.value.winner) {
        return result(adapter, card, { status: "infra", seed, error: `${error}; the control match failed too` });
      }
      return result(adapter, card, { status: "fail", level: 1, seed, error });
    }
    const w = watched.value.watched;
    snapshot ??= w.snapshot ?? null;
    if (w.played && !played) played = { seed, effects: w.effects };
  }
  if (!played) return result(adapter, card, { status: "look", error: "never played in any match", snapshot });
  if (played.effects.length || adapter.hasText?.(engine, id) === false) {
    return result(adapter, card, { status: "pass", seed: played.seed, snapshot, effects: played.effects });
  }
  return result(adapter, card, { status: "look", seed: played.seed, snapshot, error: "played, but the engine logged no effect for it" });
}

function attempt(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e) };
  }
}

// ---------------------------------------------------------------------------
// Adapters: one per game, over that game's own engine build.
// ---------------------------------------------------------------------------

async function importBuild(game, file) {
  const path = join(here, game, "dist", file);
  if (!existsSync(path)) throw new Error(`build ${game} first: node games/${game}/build.mjs`);
  return import(pathToFileURL(path).href);
}

/** Every card definition id a seat view shows. */
function viewCardIds(view) {
  const ids = new Set();
  JSON.stringify(view, (key, value) => {
    if ((key === "cardId" || key === "definitionId") && typeof value === "string") ids.add(value);
    return value;
  });
  return ids;
}

/** What the browser check mounts: the seat view and the client's card info for every card in it. */
function snapshotOf(view, info) {
  return { view, cards: Object.fromEntries([...viewCardIds(view)].flatMap((id) => (info(id) ? [[id, info(id)]] : []))) };
}

/** Whether the view offers to play that card instance (not a mulligan): only then can the browser check click it. */
const offersPlay = (view, instanceIds) =>
  (view.actions ?? []).some((action) =>
    /play|deploy|cast/i.test(action.family ?? action.kind ?? "") && [...instanceIds].some((id) => JSON.stringify(action).includes(`"${id}"`)));

const clientCards = new Map();
/** The client's card database for a game, as its build wrote it. */
function clientCardInfo(game) {
  if (!clientCards.has(game)) {
    const { cards } = JSON.parse(readFileSync(join(here, game, "dist", `${game}-cards.json`), "utf8"));
    clientCards.set(game, new Map(cards.map((c) => [c.id, c])));
  }
  return (id) => clientCards.get(game).get(id);
}

const LORCANA_SEATS = ["player_one", "player_two"];

export const lorcana = {
  game: "lorcana",
  load: () => importBuild("lorcana", "lorcana-engine.js"),
  cardId: (e, name) => e.resolveDeck(`1 ${name}`).entries[0]?.cardId ?? null,
  hasText: (e, id) => Boolean(e.cardInfo(id)?.text),
  /** The first prebuilt deck in the card's ink, with its last lines traded for 4 copies. */
  fillerDeck(e, id) {
    const inks = e.cardInfo(id)?.inkType ?? [];
    const deck = e.PREBUILT_DECKS.find((d) => e.resolveDeck(d.cards).entries.some((x) => inks.some((ink) => e.cardInfo(x.cardId)?.inkType?.includes(ink))))
      ?? e.PREBUILT_DECKS[0];
    return [deck.cards, deck.cards];
  },
  deckFor(e, id) {
    const [base] = lorcana.fillerDeck(e, id);
    const name = cardName(e, id);
    // Drop the card's own line first so the deck never holds more than 4 copies.
    const lines = base.trim().split("\n").filter((line) => line.replace(/^\d+\s+/, "") !== name);
    let removed = 0;
    while (removed < COPIES && lines.length) {
      const [qty, ...rest] = lines.pop().split(" ");
      const left = Number(qty) - (COPIES - removed);
      removed += Math.min(Number(qty), COPIES - removed);
      if (left > 0) lines.push(`${left} ${rest.join(" ")}`);
    }
    const deck = `${lines.join("\n")}\n${COPIES} ${name}`;
    return [deck, deck];
  },
  match(e, { seed, decks, watch }) {
    const session = new e.LorcanaSession({ seed, decks, seats: [{ kind: "bot", level: "normal" }, { kind: "bot", level: "hard" }] });
    let snapshot;
    let actions = 0;
    let stalled = 0;
    while (!session.winner() && actions < 4000) {
      if (watch && !snapshot && session.actor() === LORCANA_SEATS[0]) {
        const view = e.seatView(session, LORCANA_SEATS[0]);
        const mine = view.players.player_one.hand.filter((c) => c.definitionId === watch).map((c) => c.id);
        if (offersPlay(view, mine)) snapshot = snapshotOf(view, (id) => e.cardInfo(id));
      }
      const before = session.server.getStateID();
      const { acted, conceded } = session.stepBot();
      if (!acted || conceded) break;
      actions += 1;
      stalled = session.server.getStateID() === before ? stalled + 1 : 0;
      if (stalled > 50) break;
    }
    const out = { winner: session.winner() };
    if (watch) out.watched = { ...lorcanaPlays(session, watch), snapshot };
    return out;
  },
};

const LORCANA_TURN_MOVES = new Set(["playCard", "quest", "challenge", "inkCard", "passTurn", "turnStart"]);

/** Whether the watched card was played, and the engine's log keys for what followed it. */
function lorcanaPlays(session, watch) {
  const log = session.server.getMoveLogHistory();
  const definition = (id) => session.server.getCardDefinitionByInstanceId(id)?.id;
  const at = log.findIndex((m) => m.moveType === "playCard" && m.public?.some((p) => p.values?.cardId && definition(p.values.cardId) === watch));
  if (at < 0) return { played: false, effects: [] };
  const effects = log[at].public.map((p) => p.key).filter((key) => key !== "lorcana.move.playCard");
  for (const move of log.slice(at + 1)) {
    if (LORCANA_TURN_MOVES.has(move.moveType)) break;
    effects.push(...(move.public ?? []).map((p) => p.key));
  }
  return { played: true, effects };
}

function cardName(e, id) {
  const info = e.cardInfo(id);
  return info.version ? `${info.name} - ${info.version}` : info.name;
}

/**
 * A session-and-seatView engine (One Piece, Flesh and Blood, Gundam): steps both
 * bots and watches for an instance of the card leaving a hand for a play zone.
 */
function sessionMatch(e, Session, { seed, decks, watch, playZones, onStep, info }) {
  const session = new Session({ seed, decks, seats: [{ kind: "bot", level: "normal" }, { kind: "bot", level: "normal" }] });
  const [me] = e.SEATS;
  const inHand = new Set();
  let played = false;
  let snapshot;
  let actions = 0;
  let stalled = 0;
  const look = () => {
    if (!watch) return;
    const views = e.SEATS.map((seat) => e.seatView(session, seat));
    for (const [i, seat] of e.SEATS.entries()) {
      const p = views[i].players[seat];
      for (const id of inHand) if (!played && playZones(views[i], seat).some((c) => c?.id === id)) played = true;
      for (const c of p.hand) if (c?.cardId === watch) inHand.add(c.id);
    }
    const mine = views[0].players[me].hand.filter((c) => c?.cardId === watch).map((c) => c.id);
    if (!snapshot && session.actor() === me && offersPlay(views[0], mine)) snapshot = snapshotOf(views[0], info);
    onStep?.(views[0], played);
  };
  while (!session.ended() && actions < 4000) {
    look();
    const before = stateOf(session);
    const step = session.stepBot();
    if (step.error && !step.acted) throw new Error(step.error);
    if (!step.acted || step.conceded) break;
    actions += 1;
    stalled = stateOf(session) === before ? stalled + 1 : 0;
    if (stalled > 50) break;
  }
  look();
  return { winner: session.ended() ? session.winner() ?? null : null, played, snapshot };
}

const stateOf = (session) => (typeof session.stateId === "function" ? session.stateId() : session.stateId);

/** A legal deck of `size` from cards in `colors`, with `copies` of the card under test unless it is left out. */
function colorDeck(cards, { card, colors, size, copies = COPIES, include = true, fits }) {
  const lines = include ? [[card, copies]] : [];
  let count = include ? copies : 0;
  for (const c of cards) {
    if (count >= size) break;
    if (c.id === card || !fits(c) || !colors.some((color) => [c.color].flat().includes(color))) continue;
    const n = Math.min(copies, size - count);
    lines.push([c.id, n]);
    count += n;
  }
  return lines.map(([id, n]) => `${n}x ${id}`).join("\n");
}

const byName = (cards, name) => cards.find((c) => c.name.toLowerCase() === name.toLowerCase() || c.id === name)?.id ?? null;

function checked(e, text) {
  const check = e.checkDeck(text);
  if (!check.ok) throw new Error(`no legal test deck: ${check.errors.join("; ")}`);
  return [text, text];
}

export const onepiece = {
  game: "onepiece",
  load: () => importBuild("onepiece", "onepiece-engine.js"),
  cardId: (e, name) => byName(e.allCards(), name),
  hasText: (e, id) => Boolean(e.allCards().find((c) => c.id === id)?.effect),
  deck(e, id, include) {
    const cards = e.allCards();
    const card = cards.find((c) => c.id === id);
    const colors = [card.color].flat();
    const leader = card.cardType === "leader" ? card
      : cards.find((c) => c.cardType === "leader" && e.deckChoices().some((d) => d.leaderId === c.id) && [c.color].flat().some((x) => colors.includes(x)));
    const main = colorDeck(cards, { card: id, colors: [leader.color].flat(), size: 50, include: include && card.cardType !== "leader", fits: (c) => c.cardType === "character" && c.cost <= 5 });
    return checked(e, `Leader: ${leader.id}\n${main}`);
  },
  deckFor: (e, id) => onepiece.deck(e, id, true),
  fillerDeck: (e, id) => onepiece.deck(e, id, false),
  match(e, { seed, decks, watch }) {
    const name = watch && e.allCards().find((c) => c.id === watch).name;
    const log = new Map();
    const result = sessionMatch(e, e.OnePieceSession, {
      seed, decks, watch, info: clientCardInfo("onepiece"),
      playZones: (v, seat) => [...v.players[seat].characters, ...(v.players[seat].stage ? [v.players[seat].stage] : []), ...v.players[seat].trash],
      onStep: (v) => { for (const entry of v.log ?? []) log.set(entry.id, entry.text); },
    });
    if (!watch) return { winner: result.winner };
    // The engine's own log lines that name the card, after the line that plays it.
    const lines = [...log.values()];
    const at = lines.findIndex((t) => t.includes(`plays ${name}`));
    const effects = at < 0 ? [] : lines.slice(at + 1, at + 12).filter((t) => t.includes(name));
    return { winner: result.winner, watched: { played: result.played, effects, snapshot: result.snapshot } };
  },
};

export const gundam = {
  game: "gundam",
  load: () => importBuild("gundam", "gundam-engine.js"),
  cardId: (e, name) => byName(e.allCards(), name),
  hasText: (e, id) => Boolean(e.allCards().find((c) => c.id === id)?.effect),
  deck(e, id, include) {
    const cards = e.allCards();
    const card = cards.find((c) => c.id === id);
    const main = colorDeck(cards, { card: id, colors: [card.color].flat(), size: 50, include, fits: (c) => c.type === "unit" && c.level <= 4 });
    return checked(e, `${main}\n10x R-001`);
  },
  deckFor: (e, id) => gundam.deck(e, id, true),
  fillerDeck: (e, id) => gundam.deck(e, id, false),
  match(e, { seed, decks, watch }) {
    const result = sessionMatch(e, e.GundamSession, {
      seed, decks, watch, info: clientCardInfo("gundam"),
      playZones: (v, seat) => [...v.players[seat].battlefield, ...(v.players[seat].base ? [v.players[seat].base].flat() : [])],
    });
    return watch ? { winner: result.winner, watched: { played: result.played, effects: [], snapshot: result.snapshot } } : { winner: result.winner };
  },
};

/** Games whose engines this check cannot drive yet: listed under "needs a look", never filed. */
const notYet = (game, why) => ({ game, load: async () => ({}), cardId: () => { throw new Error(why); } });

export const adapters = {
  lorcana,
  onepiece,
  gundam,
  // shortcut: Flesh and Blood's session bot matches don't finish in time (10+ minutes), Digimon's engine runs bot
  // matches only through async, event-driven sessions with fixed decks, and SWU's forceteki build needs Node 26;
  // add their adapters when those are wired.
  fab: notYet("fab", "no play adapter for Flesh and Blood yet"),
  digimon: notYet("digimon", "no play adapter for Digimon yet"),
  swu: notYet("swu", "no play adapter for Star Wars: Unlimited yet"),
};

async function main() {
  const { values: a } = parseArgs({ options: { cards: { type: "string" }, out: { type: "string" }, snapshots: { type: "string" } } });
  const entries = JSON.parse(readFileSync(a.cards, "utf8")).filter((e) => e.game !== "mtg");
  mkdirSync(dirname(a.out), { recursive: true });
  writeFileSync(a.out, "");
  for (const { game, card } of entries) {
    const adapter = adapters[game];
    const r = adapter ? await playCard(adapter, card) : { game, card, status: "infra", level: null, error: "no adapter", seed: null };
    if (r.snapshot && a.snapshots) {
      mkdirSync(a.snapshots, { recursive: true });
      const file = join(a.snapshots, `${game}-${card.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`);
      writeFileSync(file, JSON.stringify(r.snapshot));
      r.snapshot = file;
    } else {
      r.snapshot = null;
    }
    console.error(`card-play: ${game} ${card} -> ${r.status}`);
    appendFileSync(a.out, `${JSON.stringify(r)}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
