import { DIGIMON_DECKS_KEY } from "../constants/storage";

/**
 * Saved Digimon decks. One localStorage key holds them all, so the member
 * backup carries them (`backup.ts`, field `digimonDecks`). `legal` is the
 * engine's verdict when the deck was last saved; matches only offer legal decks.
 */
export interface SavedDigimonDeck {
  id: string;
  name: string;
  mainDeck: string[];
  eggDeck: string[];
  legal: boolean;
  updatedAt: number;
}

const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === "string");

function isSavedDeck(value: unknown): value is SavedDigimonDeck {
  if (value === null || typeof value !== "object") return false;
  const deck = value as Record<string, unknown>;
  return (
    typeof deck.id === "string" &&
    typeof deck.name === "string" &&
    isIdList(deck.mainDeck) &&
    isIdList(deck.eggDeck) &&
    typeof deck.legal === "boolean" &&
    typeof deck.updatedAt === "number"
  );
}

/** Saved decks from a stored value; anything malformed is dropped rather than breaking the list. */
export function parseSavedDecks(raw: string | null | undefined): SavedDigimonDeck[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isSavedDeck) : [];
  } catch {
    return [];
  }
}

export function loadSavedDecks(): SavedDigimonDeck[] {
  return parseSavedDecks(localStorage.getItem(DIGIMON_DECKS_KEY)).sort((a, b) => b.updatedAt - a.updatedAt);
}

function store(decks: SavedDigimonDeck[]): SavedDigimonDeck[] {
  localStorage.setItem(DIGIMON_DECKS_KEY, JSON.stringify(decks));
  return loadSavedDecks();
}

/** Adds or replaces a deck by id and stamps it as just changed. */
export function saveDigimonDeck(deck: Omit<SavedDigimonDeck, "updatedAt">, now = Date.now()): SavedDigimonDeck[] {
  const others = loadSavedDecks().filter((saved) => saved.id !== deck.id);
  return store([...others, { ...deck, updatedAt: now }]);
}

export function deleteDigimonDeck(id: string): SavedDigimonDeck[] {
  return store(loadSavedDecks().filter((saved) => saved.id !== id));
}

/**
 * Two devices' decks combined: every deck from both, and where both have the
 * same deck, the one changed most recently. Null when neither has any.
 */
export function mergeSavedDecks(localRaw: string | null | undefined, cloudRaw: string | null | undefined): string | null {
  const byId = new Map<string, SavedDigimonDeck>();
  for (const deck of [...parseSavedDecks(cloudRaw), ...parseSavedDecks(localRaw)]) {
    const existing = byId.get(deck.id);
    if (!existing || deck.updatedAt >= existing.updatedAt) byId.set(deck.id, deck);
  }
  return byId.size ? JSON.stringify([...byId.values()]) : (localRaw ?? cloudRaw ?? null);
}
