import { exportDeckText } from "./deckCodec";
import type { DeckList } from "./types";

const SAVE_KEY = "commandtable.onepiece.deck.v1";
const EMPTY: DeckList = { leaderId: null, cards: {} };

/** The deck last open in the builder on this device. */
export function loadDeck(): DeckList {
  try {
    const value = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as DeckList | null;
    if (!value?.cards || typeof value.cards !== "object" || Array.isArray(value.cards)) return EMPTY;
    // Decks saved before the real card list held made-up demo cards.
    if ([value.leaderId ?? "", ...Object.keys(value.cards)].some((id) => id.startsWith("DEMO-"))) return EMPTY;
    return value;
  } catch {
    return EMPTY;
  }
}

/** The builder's deck as a list the engine reads; empty when there is none. */
export function loadDraftText(): string {
  const deck = loadDeck();
  return deck.leaderId ? exportDeckText(deck, []) : "";
}

export function saveDeck(deck: DeckList): void {
  localStorage.setItem(SAVE_KEY, JSON.stringify(deck));
}
