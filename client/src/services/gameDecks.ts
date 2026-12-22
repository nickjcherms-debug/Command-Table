import { GAME_DECKS_KEY } from "../constants/storage";

/**
 * Saved decks for the games that take a pasted decklist (Lorcana text lists,
 * Star Wars: Unlimited SWUDB JSON). One localStorage key holds every game's
 * decks, so the member backup carries them (`backup.ts`, field `gameDecks`).
 * `legal` is the engine's verdict when the deck was last saved; matches only
 * offer legal decks.
 */
export interface SavedGameDeck {
  id: string;
  game: string;
  name: string;
  /** The decklist as the game's engine reads it. */
  text: string;
  legal: boolean;
  updatedAt: number;
}

function isSavedDeck(value: unknown): value is SavedGameDeck {
  if (value === null || typeof value !== "object") return false;
  const deck = value as Record<string, unknown>;
  return (
    typeof deck.id === "string" &&
    typeof deck.game === "string" &&
    typeof deck.name === "string" &&
    typeof deck.text === "string" &&
    typeof deck.legal === "boolean" &&
    typeof deck.updatedAt === "number"
  );
}

/** Saved decks from a stored value; anything malformed is dropped rather than breaking the list. */
export function parseGameDecks(raw: string | null | undefined): SavedGameDeck[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isSavedDeck) : [];
  } catch {
    return [];
  }
}

const all = () => parseGameDecks(localStorage.getItem(GAME_DECKS_KEY));
// A deck is its game plus its id: one game's portal can never reach another game's deck.
const sameDeck = (a: Pick<SavedGameDeck, "game" | "id">, b: Pick<SavedGameDeck, "game" | "id">) => a.game === b.game && a.id === b.id;
const deckKey = (deck: SavedGameDeck) => `${deck.game}\u0000${deck.id}`;

/** One game's saved decks, most recently changed first. */
export function loadGameDecks(game: string): SavedGameDeck[] {
  return all()
    .filter((deck) => deck.game === game)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Adds or replaces a deck (by game and id) and stamps it as just changed; returns that game's decks. */
export function saveGameDeck(deck: Omit<SavedGameDeck, "updatedAt">, now = Date.now()): SavedGameDeck[] {
  localStorage.setItem(GAME_DECKS_KEY, JSON.stringify([...all().filter((saved) => !sameDeck(saved, deck)), { ...deck, updatedAt: now }]));
  return loadGameDecks(deck.game);
}

export function deleteGameDeck(game: string, id: string): SavedGameDeck[] {
  localStorage.setItem(GAME_DECKS_KEY, JSON.stringify(all().filter((saved) => !sameDeck(saved, { game, id }))));
  return loadGameDecks(game);
}

/**
 * Two devices' decks combined: every deck from both, and where both have the
 * same deck, the one changed most recently. Null when neither has any.
 */
export function mergeGameDecks(localRaw: string | null | undefined, cloudRaw: string | null | undefined): string | null {
  const byKey = new Map<string, SavedGameDeck>();
  for (const deck of [...parseGameDecks(cloudRaw), ...parseGameDecks(localRaw)]) {
    const existing = byKey.get(deckKey(deck));
    if (!existing || deck.updatedAt >= existing.updatedAt) byKey.set(deckKey(deck), deck);
  }
  return byKey.size ? JSON.stringify([...byKey.values()]) : (localRaw ?? cloudRaw ?? null);
}
