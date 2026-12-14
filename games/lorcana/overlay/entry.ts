// CommandTable's browser entry point for the pinned Lorcana engine.
// It is copied into the upstream checkout at lorcana-server-adapter/src/__commandtable/
// by build.mjs and bundled from there, so it imports the engine by package name.
import { LorcanaServer, createPlayerId } from "@tcg/lorcana-engine";
import { fromDeckToCardInstances } from "@tcg/lorcana-cards";
import { getAllCardsSync, getLorcanaCardCatalogSync } from "@tcg/lorcana-cards/cards/sync";
import type { LorcanaCard } from "@tcg/lorcana-types";

declare const __LORCANA_COMMIT__: string;
export const ENGINE_COMMIT: string = __LORCANA_COMMIT__;

export type DeckEntry = { cardId: string; qty: number };
export type SeatDeck = { owner: string; deck: DeckEntry[] };

/** Starts a two-player match. Seat 0 goes first unless `goingFirst` says otherwise. */
export function createMatch(options: { decks: [SeatDeck, SeatDeck]; seed: string; goingFirst?: 0 | 1 }): LorcanaServer {
  const players = options.decks.map((d) => ({ id: createPlayerId(d.owner) }));
  return new LorcanaServer({
    seed: options.seed,
    cardsMaps: fromDeckToCardInstances(options.decks),
    matchID: `ct-${options.seed}`,
    gameID: `ct-${options.seed}`,
    players,
    cardCatalog: getLorcanaCardCatalogSync(),
    goingFirst: players[options.goingFirst ?? 0].id,
    capturePatches: false,
  } as ConstructorParameters<typeof LorcanaServer>[0]);
}

/**
 * A 60-card, two-ink deck of the cheapest inkable characters in `inks`, four of each.
 * Used for smoke tests and quick AI games, not for constructed play.
 */
export function sampleDeck(inks: [string, string], set = "001"): DeckEntry[] {
  const pool = (getAllCardsSync() as LorcanaCard[])
    .filter((c) => c.set === set && c.cardType === "character" && c.inkable && c.inkType?.length === 1 && inks.includes(c.inkType[0]))
    .sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
  const picked = pool.slice(0, 15);
  if (picked.length < 15) throw new Error(`sampleDeck: only ${picked.length} cards for ${inks.join("/")}`);
  return picked.map((c) => ({ cardId: c.id, qty: 4 }));
}

export type BotMatchResult = { winner: string | null; turns: number; actions: number; reason: string; lore: number[]; errors: string[] };

/** Plays the engine's own AI against itself until the game ends or `maxActions` is reached. */
export function playBotMatch(options: { seed: number | string; maxActions?: number }): BotMatchResult {
  const seed = String(options.seed);
  const engine = createMatch({
    seed,
    decks: [
      { owner: "seat_0", deck: sampleDeck(["amber", "steel"]) },
      { owner: "seat_1", deck: sampleDeck(["ruby", "sapphire"]) },
    ],
  });
  const errors: string[] = [];
  const maxActions = options.maxActions ?? 4000;
  let actions = 0;
  let stuck = 0;
  while (!engine.isGameOver() && actions < maxActions) {
    const before = engine.getStateID();
    const result = aiStep(engine);
    actions += 1;
    if (result.blocked && !result.recovered) errors.push(`blocked: ${result.blocked.reason}`);
    if (engine.getStateID() === before) {
      stuck += 1;
      if (stuck >= 20) return { winner: null, turns: engine.getTurnNumber(), actions, reason: "stalled", lore: lore(engine), errors };
    } else stuck = 0;
  }
  const over = engine.isGameOver();
  return {
    winner: over ? (engine.getWinner() ?? null) : null,
    turns: engine.getTurnNumber(),
    actions,
    reason: over ? String((engine.getGameEndResult() as { reason?: string } | undefined)?.reason ?? "finished") : "unfinished",
    lore: lore(engine),
    errors: [...new Set(errors)].slice(0, 10),
  };
}

const lore = (engine: LorcanaServer) => ["seat_0", "seat_1"].map((seat) => engine.getLore(seat));

/**
 * One AI decision for whoever must act. The engine's planner offers no candidate
 * for an optional bag effect whose choice has no legal picks (for example
 * "you may reveal a song card" with no song among the cards looked at), and then
 * concedes. The rules let that effect resolve with nothing chosen (CR 1.2.3: do
 * as much as possible), so this resolves it with no picks instead.
 * shortcut: AI-only workaround for an upstream planner gap; drop it once the
 * pinned engine's planner handles zero-pick optional choices.
 */
export function aiStep(engine: LorcanaServer): { blocked?: { reason: string }; recovered?: boolean } {
  const before = engine.getStateID();
  const result = engine.takeAutomatedActionForCurrentActor();
  if (!result.blocked || engine.getStateID() !== before || !result.actorId) return result;
  const own = engine.getBagEffects().find((effect) => effect.chooserId === result.actorId);
  if (!own) return result;
  const resolved = engine.dispatch("resolveBag", result.actorId, { bagId: own.id, params: {} });
  return { ...result, recovered: resolved.success };
}
