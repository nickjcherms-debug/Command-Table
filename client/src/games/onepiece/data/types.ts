export type CardType = "Leader" | "Character" | "Event" | "Stage";
export type Color = "Red" | "Blue" | "Green" | "Purple" | "Black" | "Yellow";
export type Keyword = "Rush" | "Blocker";

/** Fixture or future approved catalog record. Card content is data, never engine logic. */
export interface CardDefinition {
  id: string;
  cardNumber: string;
  name: string;
  type: CardType;
  colors: Color[];
  cost: number | null;
  power: number | null;
  counter: number | null;
  life: number | null;
  keywords: Keyword[];
  set: string;
  text: string | null;
  imageUrl: string | null;
  dataSource: "fixture" | "approved-provider";
}

export interface DeckList {
  leaderId: string | null;
  cards: Record<string, number>;
}
export interface DeckIssue {
  code: "leader_missing" | "leader_type" | "count" | "color" | "copies" | "unknown_card";
  cardId?: string;
  count?: number;
}
