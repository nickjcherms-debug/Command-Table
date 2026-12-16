import { HUB_DECKS_KEY } from "../constants/storage";

/** The hub games whose decks this store keeps. */
export type HubDeckGame = "fab" | "onepiece" | "lorcana";

/**
 * Saved decks for the hub games (Flesh and Blood, One Piece, Lorcana). One
 * localStorage key holds them all, so the member backup carries them
 * (`backup.ts`, field `hubDecks`). `deck` is the game's own deck object, kept
 * as-is; `legal` is the engine's verdict when the deck was last saved.
 */
export interface SavedHubDeck {
  id: string;
  game: HubDeckGame;
  name: string;
  deck: unknown;
  legal: boolean;
  favorite: boolean;
  /** How the deck started: built by hand, imported, or rolled by the random generator. */
  origin: "built" | "imported" | "random";
  updatedAt: number;
}

const GAMES: readonly HubDeckGame[] = ["fab", "onepiece", "lorcana"];
const ORIGINS = ["built", "imported", "random"] as const;

function isSavedDeck(value: unknown): value is SavedHubDeck {
  if (value === null || typeof value !== "object") return false;
  const deck = value as Record<string, unknown>;
  return (
    typeof deck.id === "string" &&
    GAMES.includes(deck.game as HubDeckGame) &&
    typeof deck.name === "string" &&
    deck.deck !== null &&
    typeof deck.deck === "object" &&
    typeof deck.legal === "boolean" &&
    typeof deck.favorite === "boolean" &&
    ORIGINS.includes(deck.origin as SavedHubDeck["origin"]) &&
    typeof deck.updatedAt === "number"
  );
}

/** Saved decks from a stored value; anything malformed is dropped rather than breaking the list. */
export function parseHubDecks(raw: string | null | undefined): SavedHubDeck[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isSavedDeck) : [];
  } catch {
    return [];
  }
}

function all(): SavedHubDeck[] {
  return parseHubDecks(localStorage.getItem(HUB_DECKS_KEY));
}

/** One game's saved decks: favorites first, then the most recently changed. */
export function loadHubDecks(game: HubDeckGame): SavedHubDeck[] {
  return all()
    .filter((deck) => deck.game === game)
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt - a.updatedAt);
}

function store(decks: SavedHubDeck[], game: HubDeckGame): SavedHubDeck[] {
  localStorage.setItem(HUB_DECKS_KEY, JSON.stringify(decks));
  return loadHubDecks(game);
}

/** Adds or replaces a deck by id and stamps it as just changed. */
export function saveHubDeck(deck: Omit<SavedHubDeck, "updatedAt">, now = Date.now()): SavedHubDeck[] {
  return store([...all().filter((saved) => saved.id !== deck.id), { ...deck, updatedAt: now }], deck.game);
}

export function deleteHubDeck(game: HubDeckGame, id: string): SavedHubDeck[] {
  return store(all().filter((saved) => saved.id !== id), game);
}

export function newHubDeckId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `deck-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Two devices' decks combined: every deck from both, and where both have the
 * same deck, the one changed most recently. Null when neither has any.
 */
export function mergeHubDecks(localRaw: string | null | undefined, cloudRaw: string | null | undefined): string | null {
  const byId = new Map<string, SavedHubDeck>();
  for (const deck of [...parseHubDecks(cloudRaw), ...parseHubDecks(localRaw)]) {
    const existing = byId.get(deck.id);
    if (!existing || deck.updatedAt >= existing.updatedAt) byId.set(deck.id, deck);
  }
  return byId.size ? JSON.stringify([...byId.values()]) : (localRaw ?? cloudRaw ?? null);
}
