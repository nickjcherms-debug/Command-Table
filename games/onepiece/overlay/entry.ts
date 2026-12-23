// The One Piece bundle's public API (see games/onepiece/README.md).
// Copied into upstream's engine package at build time, so it imports the
// engine and cards the way that package does.
import { getAllCards } from "../../cards/src/index.ts";
import type { OPCard } from "@tcg/op-types";

/** Every card definition the engine ships (one per card number). */
export function allCards(): readonly OPCard[] {
  return getAllCards();
}

export { checkDeck, deckChoices } from "./decks.ts";
export { hideFrom } from "./fairness.ts";
export { OnePieceSession, SEATS } from "./session.ts";
export { seatView } from "./view.ts";
