import type { CardDefinition, CardType, Color, DeckList } from "./types";
import { validateDeck } from "./validateDeck";

// Empty until loadOnePieceCards() has run.
let catalog: CardDefinition[] = [];
export let CARD_MAP = new Map(catalog.map((card) => [card.id, card]));
export const getCatalog = (): readonly CardDefinition[] => catalog;
let loaded = false;

const TYPES = new Set(["Leader", "Character", "Event", "Stage"]);
function isCard(value: unknown): value is CardDefinition {
  const card = value as CardDefinition | null;
  return (
    !!card &&
    typeof card.id === "string" &&
    typeof card.cardNumber === "string" &&
    typeof card.name === "string" &&
    TYPES.has(card.type) &&
    Array.isArray(card.colors) &&
    Array.isArray(card.keywords) &&
    (card.text === null || typeof card.text === "string")
  );
}

/**
 * Loads the real card list (scripts/game-data/gen-onepiece-cards.mjs, served
 * from R2 via /onepiece/engine.json). Resolves false when it can't load: local
 * dev without a build, offline.
 */
export async function loadOnePieceCards({ force = false } = {}): Promise<boolean> {
  if (loaded && !force) return true;
  try {
    const manifest = (await (await fetch("/onepiece/engine.json", { cache: "no-cache" })).json()) as { cards?: string; cardsUrl?: string };
    const res = await fetch(manifest.cardsUrl ?? `/onepiece/${manifest.cards}`);
    if (!res.ok) return false;
    const cards: unknown = await res.json();
    if (!Array.isArray(cards) || cards.length === 0 || !cards.every(isCard)) return false;
    catalog = cards;
    CARD_MAP = new Map(catalog.map((card) => [card.id, card]));
    loaded = true;
    return true;
  } catch {
    return false;
  }
}
export interface DeckAssessment { mainCount: number; issues: ReturnType<typeof validateDeck>; valid: boolean; }
export interface CardSearch { query?: string; type?: CardType | "All"; color?: Color | "All" | "Multicolor"; leaderColors?: Color[]; }

export function searchCatalog({ query = "", type = "All", color = "All", leaderColors }: CardSearch = {}, cards: readonly CardDefinition[] = catalog): CardDefinition[] {
  const needle = query.trim().toLocaleLowerCase();
  return cards.filter((card) =>
    (type === "All" || card.type === type) &&
    (color === "All" || (color === "Multicolor" ? card.colors.length > 1 : card.colors.includes(color))) &&
    (!leaderColors || card.type === "Leader" || card.colors.every((entry) => leaderColors.includes(entry))) &&
    (!needle || `${card.id} ${card.cardNumber} ${card.name} ${card.type} ${card.colors.join(" ")} ${card.keywords.join(" ")} ${card.text ?? ""}`.toLocaleLowerCase().includes(needle)),
  );
}
export function assessDeck(deck: DeckList): DeckAssessment {
  const issues = validateDeck(deck, CARD_MAP);
  return {
    mainCount: Object.values(deck.cards).reduce((sum, count) => sum + (Number.isInteger(count) && count > 0 ? count : 0), 0),
    issues,
    valid: issues.length === 0,
  };
}
