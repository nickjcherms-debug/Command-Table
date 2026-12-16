// Shapes the One Piece engine bundle (games/onepiece/overlay) hands the client.
// They mirror overlay/view.ts, overlay/decks.ts and overlay/cards.ts; the
// client renders them as-is.

export type Seat = "south" | "north";
export const SEATS: readonly Seat[] = ["south", "north"];

export type BotLevel = "easy" | "normal" | "hard";
export type SeatSetup = { kind: "human" } | { kind: "bot"; level: BotLevel };

/** A deck someone built: a Leader plus main-deck card ids and counts. */
export interface CustomDeck {
  name: string;
  leaderId: string;
  cards: { id: string; count: number }[];
}

/** A prebuilt deck id or a custom deck. */
export type DeckSpec = string | CustomDeck;

export interface PrebuiltDeck {
  id: string;
  name: string;
  leaderId: string;
  colors: string[];
}

/** What a random deck is built around (overlay/decks.ts `randomDeck`). */
export interface RandomDeckOptions {
  color?: string;
  trait?: string;
  seed: string;
}

export interface RandomThemes {
  colors: string[];
  traits: string[];
}

/** The engine's standard-format check for a custom deck. */
export interface DeckCheck {
  valid: boolean;
  issues: string[];
  unknown: string[];
  unplayable: string[];
}

export type CardType = "leader" | "character" | "event" | "stage" | "don";

/** One card from onepiece-cards.json (overlay/cards.ts `cardRecord`). */
export interface CardInfo {
  id: string;
  name: string;
  cardType: CardType;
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

/** A card as the engine shows it to one seat; hidden cards carry no identity. */
export interface ProjectedCard {
  instanceId: string | null;
  cardId: string | null;
  name: string | null;
  owner: Seat;
  zone: string;
  rested: boolean;
  attachedDon: number;
  lifeValue: number | null;
  power: number | null;
  cost: number | null;
  attribute: string[] | null;
  hidden: boolean;
}

export interface PlayerView {
  seat: Seat;
  playerName: string;
  leader: ProjectedCard;
  handCount: number;
  deckCount: number;
  lifeCount: number;
  trash: ProjectedCard[];
  stage: ProjectedCard | null;
  characters: (ProjectedCard | null)[];
  hand: ProjectedCard[];
  life: ProjectedCard[];
  deckTop: ProjectedCard | null;
  activeDon: number;
  restedDon: number;
  donDeckCount: number;
}

export interface BattleView {
  attackerId: string;
  targetId: string;
  defendingSeat: Seat;
  step: "declare" | "block" | "counter" | "damage" | "complete";
  blockerId: string | null;
  counterTotal: number;
  attackPower: number;
  defensePower: number;
  result: "pending" | "hit" | "ko" | "blocked" | "no_damage";
}

export interface ActionView {
  index: number;
  type: string;
  label: string;
  sourceId?: string;
  targetId?: string;
  targetName?: string;
}

export interface PromptOption {
  id: string;
  label: string;
  value: string;
  targetId?: string;
  enabled?: boolean;
}

export type ChoiceKind = "confirm" | "selectCards" | "selectTargets" | "orderCards" | "costPayment" | "chooseOption";

export interface PromptView {
  id: string;
  label: string;
  details: string;
  choiceKind: ChoiceKind | null;
  options: PromptOption[];
  minSelections: number;
  maxSelections: number;
}

export interface PromptAnswer {
  optionId?: string;
  selectedIds?: string[];
}

export interface LogEntry {
  id: string;
  turn: number;
  message: string;
}

export interface SeatView {
  seat: Seat;
  stateId: number;
  status: "setup" | "active" | "finished";
  turn: number;
  phase: string;
  activeSeat: Seat;
  actor?: Seat;
  winner?: Seat;
  finishReason: string | null;
  ended: boolean;
  players: Record<Seat, PlayerView>;
  battle: BattleView | null;
  actions: ActionView[];
  prompt: PromptView | null;
  log: LogEntry[];
}

export interface MatchSnapshot {
  views: Partial<Record<Seat, SeatView>>;
  /** Card records for cards first seen in this snapshot. */
  cards: Record<string, CardInfo>;
  rejection?: string;
}

export type WorkerRequest =
  | { id: number; type: "decks" }
  | { id: number; type: "cards" }
  | { id: number; type: "check"; deck: CustomDeck }
  | { id: number; type: "prebuilt"; deckId: string }
  | { id: number; type: "import"; text: string; name: string }
  | { id: number; type: "export"; deck: CustomDeck }
  | { id: number; type: "themes" }
  | { id: number; type: "random"; options: RandomDeckOptions }
  | { id: number; type: "start"; decks: [DeckSpec, DeckSpec]; seats: [SeatSetup, SeatSetup]; seed?: string }
  | { id: number; type: "act"; seat: Seat; index: number; stateId: number }
  | { id: number; type: "answer"; seat: Seat; stateId: number; answer: PromptAnswer }
  | { id: number; type: "concede"; seat: Seat }
  | { id: number; type: "end" };

export type WorkerMessage =
  | { type: "result"; id: number; value: unknown }
  | { type: "error"; id: number; message: string }
  | { type: "snapshot"; snapshot: MatchSnapshot };
