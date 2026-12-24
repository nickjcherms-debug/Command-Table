import type { RolledDeck, TargetBracket } from "./build";
import type { DeckStyle } from "./themes";

/**
 * The deck builder generator's last decks, on this device only: a scratch list
 * to reopen from, not part of the member backup (saved decks are).
 */
export const RECENT_DECKS_KEY = "phase-generated-decks";
export const RECENT_DECKS_LIMIT = 15;

export interface RecentDeck {
  at: number;
  prompt: string;
  style: DeckStyle;
  target: TargetBracket;
  /** The engine's bracket reading, or null when card data wasn't loaded. */
  tier: 1 | 2 | 3 | 4 | 5 | null;
  deck: RolledDeck;
}

function isRecent(value: unknown): value is RecentDeck {
  const entry = value as RecentDeck | null;
  return (
    !!entry &&
    typeof entry.at === "number" &&
    typeof entry.prompt === "string" &&
    typeof entry.deck?.commander === "string" &&
    Array.isArray(entry.deck.cards)
  );
}

export function loadRecentDecks(): RecentDeck[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENT_DECKS_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter(isRecent).sort((a, b) => b.at - a.at) : [];
  } catch {
    return [];
  }
}

function store(next: RecentDeck[]): RecentDeck[] {
  try {
    localStorage.setItem(RECENT_DECKS_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the list just isn't kept.
  }
  return next;
}

/** Adds a deck to the front and returns the list, trimmed to the limit. */
export function addRecentDeck(entry: RecentDeck): RecentDeck[] {
  return store([entry, ...loadRecentDecks()].slice(0, RECENT_DECKS_LIMIT));
}

/** Removes the deck generated at `at` and returns the list. */
export function removeRecentDeck(at: number): RecentDeck[] {
  return store(loadRecentDecks().filter((entry) => entry.at !== at));
}

/** Empties the list. */
export function clearRecentDecks(): RecentDeck[] {
  return store([]);
}
