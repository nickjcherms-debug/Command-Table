// The Gundam bundle's public API (see games/gundam/README.md).
// Copied into upstream's bot-bench tool at build time, so it imports the
// engine, cards and bench decks the way that tool does.
import { playMatch, type PlayerId } from "@tcg/gundam-engine";
import * as GundamCards from "@tcg/gundam-cards";
import type { Card } from "@tcg/gundam-types";

import { buildBenchRuntime, PLAYER_ONE, PLAYER_TWO, REGISTERED_DECKS, type BenchDeckId } from "../src/runtime.ts";
import { REGISTERED_STRATEGIES } from "../src/strategies.ts";

/** The decks the engine's bots are benchmarked on. */
export const PREBUILT_DECKS = Object.keys(REGISTERED_DECKS) as BenchDeckId[];

export interface BotMatchResult {
  winner: "p1" | "p2" | null;
  termination: string;
  winReason: string | null;
  actions: number;
}

/** The engine's strongest registered AI plays itself with two prebuilt decks. */
export function playBotMatch(options: { seed: string; decks?: [BenchDeckId, BenchDeckId]; maxActions?: number }): BotMatchResult {
  const [p1, p2] = options.decks ?? ["ef-starter", "seed-aggro"];
  const { runtime, staticResources } = buildBenchRuntime({ p1Deck: REGISTERED_DECKS[p1], p2Deck: REGISTERED_DECKS[p2], seed: options.seed });
  const bot = REGISTERED_STRATEGIES["combat-aware"];
  const outcome = playMatch(runtime, new Map<PlayerId, typeof bot>([[PLAYER_ONE, bot], [PLAYER_TWO, bot]]), staticResources, {
    maxActions: options.maxActions ?? 3000,
    trace: false,
  });
  return {
    winner: outcome.winner === PLAYER_ONE ? "p1" : outcome.winner === PLAYER_TWO ? "p2" : null,
    termination: outcome.termination,
    winReason: outcome.winReason,
    actions: outcome.actionCount,
  };
}

/** Every card definition the engine ships (one per card number). */
export function allCards(): Card[] {
  const byNumber = new Map<string, Card>();
  for (const value of Object.values(GundamCards)) {
    if (value && typeof value === "object" && typeof (value as { cardNumber?: unknown }).cardNumber === "string") {
      byNumber.set((value as Card).cardNumber, value as Card);
    }
  }
  return [...byNumber.values()];
}

export { checkDeck } from "./decks.ts";
export { GundamSession, SEATS, playSessionBotMatch } from "./session.ts";
export { seatView } from "./view.ts";
