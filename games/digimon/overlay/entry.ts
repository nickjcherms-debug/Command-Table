// Command Table's entry point into the Aegis Digimon engine (browser build).
// Milestone 1 exposes a self-contained AI-vs-AI match, which proves the rules
// engine, the card registry and the bot all run in the browser. The playable
// session API (seat views, legal actions, intents) is milestone 2.
import "#api/cards/index";
import type { Seat } from "@aegis/shared";
import { BotDifficulty } from "@aegis/shared/bot/BotDifficulty";
import { BotStyle } from "@aegis/shared/bot/BotStyle";
import type { GameEngine } from "#api/engine/GameEngine";
import { BLUE_DECK, RED_DECK } from "#api/engine/testDecks";
import { runBotMatch } from "#api/bot/matchHarness";
import { createLevelBotOptions } from "#api/bot/levels/createLevelBotOptions";
import { mainActionReady } from "#api/bot/training/actions";

declare const __AEGIS_COMMIT__: string;

export const engineInfo = { engine: "aegis", commit: __AEGIS_COMMIT__ } as const;

export interface BotMatchSummary {
  winnerSeat: Seat | null;
  reason: string | null;
  turns: number;
  errors: string[];
}

/** Plays one complete match between two Standard-level bots with Aegis's starter decks. */
export async function playBotMatch({ seed, turnLimit = 60 }: { seed: number; turnLimit?: number }): Promise<BotMatchSummary> {
  const decks = [RED_DECK, BLUE_DECK] as const;
  const seats = ([0, 1] as const).map((seat) => ({
    deck: decks[seat],
    canChooseMainAction: mainActionReady,
    policyFactory: (engine: GameEngine, policySeat: Seat) =>
      createLevelBotOptions({
        engine,
        seat: policySeat,
        deck: decks[seat],
        seed: seed + policySeat * 7919,
        difficulty: BotDifficulty.STANDARD.value,
        style: BotStyle.BALANCED.value,
      }).policy!,
  }));
  const match = await runBotMatch({ seed, seats: [seats[0]!, seats[1]!], turnLimit, headless: true });
  return {
    winnerSeat: match.winnerSeat ?? null,
    reason: match.reason ?? null,
    turns: match.turnCount,
    errors: [...match.errors],
  };
}

export { createSession } from "./session.js";
export type { BotDifficultyLevel, BotStyleName, DigimonSession, SeatController, SeatView, SessionOptions, SessionUpdate } from "./session.js";
export { cardInfo, prebuiltDecks } from "./catalog.js";
export { checkDeck, deckSection, exportDeckList, importDeckList, searchCards, EGG_DECK_MAX, MAIN_DECK_SIZE } from "./decks.js";
export type { CardSearch, CardSearchResult, DeckCheck, DeckImport, Decklist } from "./decks.js";
export type { CardInfo, PrebuiltDeck } from "./catalog.js";
