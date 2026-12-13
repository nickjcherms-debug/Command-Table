// Card and deck data for Command Table's Digimon screens, from the pinned Aegis build.
import { getCardDefinition } from "@aegis/shared/cards/registry";
import { cardImageUrls } from "@aegis/shared/cards/images";
import { ALL_FAMOUS_DECKS, isFamousDeckAvailable } from "@aegis/shared/decks/index";

export interface CardInfo {
  cardId: string;
  name: string;
  kinds: string[];
  colors: string[];
  level: number | null;
  playCost: number | null;
  dp: number | null;
  evoCosts: { color: string; level: number; cost: number }[];
  forms: string[];
  attributes: string[];
  types: string[];
  effectText: string;
  inheritedEffectText: string;
  securityEffectText: string;
  rarity: string;
  /** Image candidates in preference order. Only absolute URLs: Aegis's own mirror isn't hosted here. */
  imageUrls: string[];
}

export function cardInfo(cardId: string, artId?: string): CardInfo | null {
  const definition = getCardDefinition(cardId);
  if (definition === undefined) return null;
  return {
    cardId: definition.cardId,
    name: definition.nameEn,
    kinds: [...definition.kinds],
    colors: [...definition.colors],
    level: definition.level ?? null,
    playCost: definition.playCost >= 0 ? definition.playCost : null,
    dp: definition.dp > 0 ? definition.dp : null,
    evoCosts: definition.evoCosts.map((evo) => ({ color: String(evo.color), level: evo.level, cost: evo.memoryCost })),
    forms: [...(definition.forms ?? [])],
    attributes: [...(definition.attributes ?? [])],
    types: [...(definition.types ?? [])],
    effectText: definition.effectText ?? "",
    inheritedEffectText: definition.inheritedEffectText ?? "",
    securityEffectText: definition.securityEffectText ?? "",
    rarity: definition.rarity ?? "",
    imageUrls: cardImageUrls(cardId, artId).filter((url) => url.startsWith("https://")),
  };
}

export interface PrebuiltDeck {
  deckId: string;
  name: string;
  archetype: string;
  colors: string[];
  category: "official-recipe" | "historical-meta" | "tournament-result";
  mainDeck: string[];
  eggDeck: string[];
}

/** Official starter recipes and Aegis's validated meta decks that the engine can play. */
export function prebuiltDecks(): PrebuiltDeck[] {
  return ALL_FAMOUS_DECKS.filter(isFamousDeckAvailable).map((deck) => ({
    deckId: deck.deckId,
    name: deck.name,
    archetype: deck.archetype,
    colors: [...deck.colors],
    category: deck.category ?? (deck.sourceType === "product_recipe" ? "official-recipe" : "historical-meta"),
    mainDeck: [...deck.decklist.mainDeck],
    eggDeck: [...deck.decklist.eggDeck],
  }));
}
