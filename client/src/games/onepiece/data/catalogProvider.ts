import { CARD_CATALOG } from "./catalog";
import type { CardDefinition, CardType, Color, DeckList } from "../engine/types";
import { isPlaytestSupported, validateDeck } from "../engine/rules";

export const CARD_MAP = new Map(CARD_CATALOG.map((card) => [card.id, card]));
export interface DeckAssessment { mainCount: number; issues: ReturnType<typeof validateDeck>; valid: boolean; playtestable: boolean; unsupportedCardIds: string[]; }
export interface CardSearch { query?: string; type?: CardType | "All"; color?: Color | "All" | "Multicolor"; leaderColors?: Color[]; }

/** Provider boundary: replace fixture catalog with an approved normalized data source. */
export function searchCatalog({ query = "", type = "All", color = "All", leaderColors }: CardSearch = {}): CardDefinition[] {
  const needle = query.trim().toLocaleLowerCase();
  return CARD_CATALOG.filter((card) =>
    (type === "All" || card.type === type) &&
    (color === "All" || (color === "Multicolor" ? card.colors.length > 1 : card.colors.includes(color))) &&
    (!leaderColors || card.type === "Leader" || card.colors.every((entry) => leaderColors.includes(entry))) &&
    (!needle || `${card.id} ${card.cardNumber} ${card.name} ${card.type} ${card.colors.join(" ")} ${card.keywords.join(" ")} ${card.text ?? ""}`.toLocaleLowerCase().includes(needle)),
  );
}
export function assessDeck(deck: DeckList): DeckAssessment {
  const issues = validateDeck(deck, CARD_MAP);
  const unsupportedCardIds = Object.keys(deck.cards).filter((id) => {
    const card = CARD_MAP.get(id);
    return card !== undefined && !isPlaytestSupported(card);
  });
  return {
    mainCount: Object.values(deck.cards).reduce((sum, count) => sum + (Number.isInteger(count) && count > 0 ? count : 0), 0),
    issues,
    valid: issues.length === 0,
    playtestable: issues.length === 0 && unsupportedCardIds.length === 0,
    unsupportedCardIds,
  };
}
