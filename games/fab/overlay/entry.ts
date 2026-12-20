// The Flesh and Blood bundle's public API (see games/fab/README.md).
// Copied into the upstream engine package at build time, so it imports the
// engine's own modules by relative path.
import { fleshAndBloodDeckCardLibrary } from "../../cards/src/deck-library.ts";
import { playFabMatch } from "../src/automation/bench/play-match.ts";
import { FAB_DECK_TEXT_FIXTURES } from "../src/automation/deck-text-fixtures.ts";

export interface FabDeck {
  id: string;
  name: string;
  hero: string;
  format: string;
}

/** The tournament decks the engine's bots are tuned on. */
export const PREBUILT_DECKS: FabDeck[] = FAB_DECK_TEXT_FIXTURES.map((deck) => ({
  id: deck.id,
  name: deck.name,
  hero: deck.hero,
  format: deck.format,
}));

/** A prebuilt deck written out as a pasteable list, the shape checkDeck reads. */
export function prebuiltDeckText(id: string): string {
  const deck = FAB_DECK_TEXT_FIXTURES.find((candidate) => candidate.id === id);
  if (!deck) throw new Error(`Unknown deck ${id}`);
  const format = deck.format === "silver-age" ? "Silver Age" : "Classic Constructed";
  return [`Name: ${deck.name}`, `Hero: ${deck.hero}`, `Format: ${format}`, "", "Arena cards", deck.arena.trim(), "", "Deck cards", deck.mainDeck.trim()].join("\n");
}

/** Ids of the cards this engine build has executable rules for. */
export const PLAYABLE_CARD_IDS: string[] = fleshAndBloodDeckCardLibrary.map((card) => card.canonicalId);

export interface BotMatchResult {
  winner: "p1" | "p2" | null;
  termination: string;
  winReason: string | null;
  turns: number;
  actions: number;
  error?: string;
}

/** The engine's heuristic AI plays itself with two prebuilt decks. */
export function playBotMatch(options: { seed: string; decks?: [string, string]; maxActions?: number }): BotMatchResult {
  const [p1Deck, p2Deck] = options.decks ?? [PREBUILT_DECKS[0].id, PREBUILT_DECKS[1].id];
  const played = playFabMatch({
    cardLibrary: fleshAndBloodDeckCardLibrary,
    seed: options.seed,
    p1Strategy: "heuristic",
    p2Strategy: "heuristic",
    p1Deck,
    p2Deck,
    maxActions: options.maxActions ?? 3000,
    considerHeads: 0,
  });
  return {
    winner: played.winnerId === played.player1Id ? "p1" : played.winnerId === played.player2Id ? "p2" : null,
    termination: played.termination,
    winReason: played.winReason,
    turns: played.turnCount,
    actions: played.actionCount,
    ...(played.error ? { error: played.error } : {}),
  };
}

export { FabSession, SEATS, playSessionBotMatch } from "./session.ts";
export { seatView } from "./view.ts";
export { checkDeck } from "./decks.ts";
