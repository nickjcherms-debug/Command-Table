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
  const id = adapter.cardId(engine, card);
  if (!id) return result(adapter, card, { status: "look", error: "not in engine" });

  let played = null;
  let snapshot = null;
  for (let i = 1; i <= seeds; i++) {
    const seed = `card-play-${i}`;
    const watched = attempt(() => adapter.match(engine, { seed, decks: adapter.deckFor(engine, id), watch: id }));
    if (!watched.ok || !watched.value.winner) {
      const control = attempt(() => adapter.match(engine, { seed, decks: adapter.fillerDeck(engine, id) }));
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
        if (view.players.player_one.hand.some((c) => c.definitionId === watch)) snapshot = view;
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

export const adapters = { lorcana };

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

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
