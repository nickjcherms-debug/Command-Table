// The One Piece card database for the client: one record per card the engine
// knows, with text, stats, the image the engine's data names, and whether the
// engine has rules for the card's printed effect.
import { getAllCards } from "@tcg/op-cards";
import type { OPCard } from "@tcg/op-types";

export interface CardRecord {
  id: string;
  name: string;
  cardType: OPCard["cardType"];
  colors: string[];
  cost?: number;
  power?: number;
  counter?: number;
  life?: number;
  traits: string[];
  attribute: string[];
  text: string;
  trigger?: string;
  setId: string;
  rarity: string;
  image: string | null;
  playable: boolean;
}

/**
 * Whether the engine can play the card as printed: a card with effect text
 * needs structured effects in the engine's data; a card without text plays as is.
 */
export function isPlayable(card: OPCard): boolean {
  const hasText = Boolean(card.effect && card.effect.trim() && card.effect.trim() !== "-");
  if (!hasText) return true;
  const effects = card.effects as { effects?: unknown[]; keywords?: unknown[]; [key: string]: unknown } | undefined;
  if (!effects) return false;
  return Object.values(effects).some((value) => (Array.isArray(value) ? value.length > 0 : Boolean(value)));
}

export function cardRecord(card: OPCard): CardRecord {
  const printing = card.printings?.find((p) => p.imageUrl) ?? card.printings?.[0];
  const numeric = card as Partial<Record<"cost" | "power" | "counter" | "life", number>>;
  const trigger = (card as { trigger?: string }).trigger;
  return {
    id: card.id,
    name: card.name,
    cardType: card.cardType,
    colors: [...card.color],
    ...(typeof numeric.cost === "number" ? { cost: numeric.cost } : {}),
    ...(typeof numeric.power === "number" ? { power: numeric.power } : {}),
    ...(typeof numeric.counter === "number" ? { counter: numeric.counter } : {}),
    ...(typeof numeric.life === "number" ? { life: numeric.life } : {}),
    traits: [...(card.traits ?? [])],
    attribute: card.attribute === undefined ? [] : Array.isArray(card.attribute) ? [...card.attribute] : [card.attribute],
    text: card.effect ?? "",
    ...(trigger ? { trigger } : {}),
    setId: card.setId,
    rarity: card.rarity,
    image: printing?.imageUrl ?? card.i18n?.en?.imageUrl ?? null,
    playable: isPlayable(card),
  };
}

/** Every card except DON!! cards, sorted by id. */
export function cardDatabase(): CardRecord[] {
  return getAllCards()
    .filter((card) => card.cardType !== "don")
    .map(cardRecord)
    .sort((a, b) => a.id.localeCompare(b.id));
}
