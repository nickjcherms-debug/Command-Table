// The Lorcana bundle's public API (see games/lorcana/README.md).
import { getAllCardsByIdSync } from "@tcg/lorcana-cards/cards/sync";
import { PREBUILT_DECKS } from "./decks";

export { LorcanaSession, SEATS, playBotMatch, resolveDeck } from "./session";
export type { BotLevel, DeckCheck, Seat, SeatConfig, SessionConfig } from "./session";
export { PREBUILT_DECKS };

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
}

let byId: Record<string, Record<string, unknown>> | undefined;

/** Card text and stats by definition id, or undefined for an unknown id. */
export function cardInfo(cardId: string): LorcanaCardInfo | undefined {
  byId ??= getAllCardsByIdSync() as unknown as Record<string, Record<string, unknown>>;
  const card = byId[cardId];
  if (!card) return undefined;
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
    text: card.text as string | undefined,
    setCode: printing?.setCode,
    collectorNumber: printing?.collectorNumber,
  };
}
