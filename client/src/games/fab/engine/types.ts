// Shapes the Flesh and Blood engine bundle (games/fab/overlay) hands the client.
// They mirror overlay/view.ts; the client renders them as-is.

export type Seat = "player_one" | "player_two";
export const SEATS: readonly Seat[] = ["player_one", "player_two"];

export type BotLevel = "easy" | "normal" | "hard";
export type SeatSetup = { kind: "human" } | { kind: "bot"; level: BotLevel };

export type FabFormat = "classic-constructed" | "silver-age";

/** A deck someone built: a hero plus every arena and main-deck card (canonical ids). */
export interface CustomDeck {
  name: string;
  format: FabFormat;
  heroId: string;
  cards: { id: string; count: number }[];
}

/** A prebuilt deck id or a custom deck. */
export type DeckSpec = string | CustomDeck;

/** The engine's construction check for a custom deck. */
export interface DeckCheck {
  valid: boolean;
  issues: string[];
  unresolved: string[];
  unplayable: string[];
}

export interface PrebuiltDeck {
  id: string;
  name: string;
  hero: string;
  format: string;
}

/** One card from fab-cards.json (games/fab/build.mjs `buildCardDatabase`). */
export interface CardInfo {
  id: string;
  name: string;
  types: string[];
  typeText: string;
  text: string;
  keywords: string[];
  pitch?: number;
  cost?: number;
  power?: number;
  defense?: number;
  health?: number;
  intelligence?: number;
  arcane?: number;
  image: string | null;
  printing: string | null;
  playable: boolean;
}

export type StatKey = "power" | "defense" | "cost" | "pitch" | "life" | "intellect";

export interface CardView {
  id: string;
  cardId: string;
  tapped: boolean;
  counters: { name: string; count: number }[];
  stats: Partial<Record<StatKey, number>>;
}

/** A card the seat can identify, or null for a face-down card. */
export type CardSlot = CardView | null;

export interface PlayerView {
  seat: Seat;
  life: number;
  actionPoints: number;
  resourcePoints: number;
  intellect: number;
  hero: CardSlot;
  deckCount: number;
  handCount: number;
  hand: CardSlot[];
  arsenal: CardSlot[];
  pitch: CardSlot[];
  graveyard: CardSlot[];
  banished: CardSlot[];
  arena: CardSlot[];
  equipment: { head: CardSlot; chest: CardSlot; arms: CardSlot; legs: CardSlot };
  weapons: CardSlot[];
  soulCount: number;
}

export interface ChainLinkView {
  attack: CardSlot;
  attacker?: Seat;
  defender?: Seat;
  power?: number;
  defenders: CardSlot[];
}

export interface StackItemView {
  label: string;
  controller?: Seat;
  source: CardSlot;
}

export interface ActionView {
  index: number;
  move: string;
  label: string;
  /** The cards the action names (played, activated, defending, pitched or chosen). */
  cardIds: string[];
}

export interface SeatView {
  seat: Seat;
  stateId: number;
  turn: number;
  phase: string;
  activeSeat?: Seat;
  prioritySeat?: Seat;
  actor?: Seat;
  winner?: Seat;
  ended: boolean;
  endReason: string | null;
  players: Record<Seat, PlayerView>;
  combat: { open: boolean; step: string; linkNumber: number; active: ChainLinkView | null; closedLinks: number } | null;
  stack: StackItemView[];
  actions: ActionView[];
}

export interface MatchSnapshot {
  /** One view per person at the table (both on the same device). */
  views: Partial<Record<Seat, SeatView>>;
  /** Card info for card ids the client has not been sent yet. */
  cards: Record<string, CardInfo>;
  /** The engine refused the last action, or the AI stopped. */
  rejection?: string;
}

export type WorkerRequest =
  | { id: number; type: "decks" }
  | { id: number; type: "cards" }
  | { id: number; type: "check"; deck: CustomDeck }
  | { id: number; type: "prebuilt"; deckId: string }
  | { id: number; type: "import"; text: string; name: string; format: FabFormat }
  | { id: number; type: "export"; deck: CustomDeck }
  | { id: number; type: "start"; decks: [DeckSpec, DeckSpec]; seats: [SeatSetup, SeatSetup]; seed?: string }
  | { id: number; type: "act"; seat: Seat; index: number; stateId: number }
  | { id: number; type: "concede"; seat: Seat }
  | { id: number; type: "end" };

export type WorkerMessage =
  | { type: "snapshot"; snapshot: MatchSnapshot }
  | { type: "result"; id: number; value: unknown }
  | { type: "error"; id: number; message: string };
