// The One Piece bundle's public API (see games/onepiece/README.md).
// Copied into the upstream engine package at build time, so it imports the
// engine's own modules by relative path.
import "../src/index.ts";

export { OnePieceSession, SEATS, playSessionBotMatch as playBotMatch, type PromptAnswer, type SessionConfig } from "./session.ts";
export { seatView, firstAnswer, type SeatView } from "./view.ts";
export { cardDatabase, type CardRecord } from "./cards.ts";
export { PREBUILT_DECKS, checkDeck, exportDeckText, importDeckText, prebuiltAsCustom, randomDeck, randomDeckThemes, type CustomDeck, type DeckCheck, type DeckSpec, type RandomDeckOptions } from "./decks.ts";
