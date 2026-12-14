// Card text and stats by definition id.
import { getAllCardsByIdSync } from "@tcg/lorcana-cards/cards/sync";

export interface LorcanaCardInfo {
  id: string;
  name: string;
  version?: string;
  cardType: string;
  inkType: string[];
  cost: number;
  inkable: boolean;
  strength?: number;
  willpower?: number;
  lore?: number;
  moveCost?: number;
  text?: string;
  /** Printing for runtime image lookup (Lorcast), as Magic uses Scryfall. */
  setCode?: string;
  collectorNumber?: string;
  /** Card image (Lorcast's CDN), loaded at runtime like Magic's Scryfall images. */
  imageUrl?: string;
}

/** Card text is a string or structured ability entries; the client gets one string. */
function rulesText(text: unknown): string | undefined {
  if (typeof text === "string") return text;
  if (!Array.isArray(text)) return undefined;
  return text
    .map((entry: { title?: string; description?: string }) => [entry.title, entry.description].filter(Boolean).join(" — "))
    .join("\n");
}

let byId: Record<string, Record<string, unknown>> | undefined;

/** Card text and stats by definition id, or undefined for an unknown id. */
export function cardInfo(cardId: string): LorcanaCardInfo | undefined {
  byId ??= getAllCardsByIdSync() as unknown as Record<string, Record<string, unknown>>;
  const card = byId[cardId];
  if (!card) return undefined;
  const lorcast = (card.externalIds as { lorcast?: string } | undefined)?.lorcast;
  const printing = (card.printings as { setCode?: string; collectorNumber?: string }[] | undefined)?.[0];
  return {
    id: card.id as string,
    name: card.name as string,
    version: card.version as string | undefined,
    cardType: card.cardType as string,
    inkType: (card.inkType as string[] | undefined) ?? [],
    cost: card.cost as number,
    inkable: Boolean(card.inkable),
    strength: card.strength as number | undefined,
    willpower: card.willpower as number | undefined,
    lore: card.lore as number | undefined,
    moveCost: card.moveCost as number | undefined,
    text: rulesText(card.text),
    setCode: printing?.setCode,
    collectorNumber: printing?.collectorNumber,
    imageUrl: lorcast ? `https://cards.lorcast.io/card/digital/normal/${lorcast}.avif` : undefined,
  };
}
