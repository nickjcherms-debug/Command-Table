// Shapes the Lorcana engine bundle (games/lorcana/overlay) hands the client.
// They mirror overlay/view.ts and overlay/cards.ts; the client renders them as-is.

import type { Cue } from "../../shared/hud/cues";
import type { LogLine } from "../../shared/hud/MatchLog";

export type Seat = "player_one" | "player_two";
export const SEATS: readonly Seat[] = ["player_one", "player_two"];

export type BotLevel = "easy" | "normal" | "hard";
export type SeatSetup = { kind: "human" } | { kind: "bot"; level: BotLevel };

export interface PrebuiltDeck {
  id: string;
  name: string;
  cards: string;
}

export interface CardInfo {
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
  setCode?: string;
  collectorNumber?: string;
  imageUrl?: string;
}

export interface CardView {
  id: string;
  definitionId?: string;
  exerted: boolean;
  drying: boolean;
  damage: number;
  strength?: number;
  willpower?: number;
  lore?: number;
  cost?: number;
  keywords: string[];
  atLocationId?: string;
  cardsUnder: number;
}

export interface PlayerView {
  seat: Seat;
  lore: number;
  loreToWin: number;
  inkAvailable: number;
  inkTotal: number;
  deckCount: number;
  handCount: number;
  hand: CardView[];
  play: CardView[];
  inkwell: CardView[];
  discard: CardView[];
}

export type ActionFamily =
  | "chooseWhoGoesFirst"
  | "alterHand"
  | "resolveBag"
  | "resolveEffect"
  | "putCardIntoInkwell"
  | "playCard"
  | "activateAbility"
  | "quest"
  | "challenge"
  | "moveCharacterToLocation";

export interface ActionView {
  index: number;
  family: ActionFamily;
  cardId?: string;
  targetIds: string[];
  payment?: string;
  paymentCardIds: string[];
  abilityIndex?: number;
  choiceIndex?: number;
  /** What the card says for that choice. */
  choiceLabel?: string;
  resolveOptional?: boolean;
  mulliganIds?: string[];
  firstPlayer?: Seat;
}

/** One place a looked-at card may go. */
export interface ChoicePlace {
  id: string;
  /** "hand", "deck-top", "deck-bottom", "discard", "play" or "inkwell". */
  zone: string;
  min: number;
  max: number | null;
  /** Takes every looked-at card not placed elsewhere. */
  remainder: boolean;
  cardIds: string[];
}

/** What an effect asks this seat. */
export interface ChoiceView {
  id: string;
  sourceId: string;
  kind: "discard" | "target" | "look";
  min: number;
  max: number;
  canDecline: boolean;
  /** Cards and players to pick from: one list, or one per pick when each has its own role. */
  candidates: string[][];
  roles?: string[];
  /** Looked-at cards, top of the deck first. */
  looked?: { cardIds: string[]; places: ChoicePlace[] };
  /** Every card the question is about. */
  cards: CardView[];
}

/** Picks in order; or each looked-at card's place, nearest the top of the deck first; or a refusal. */
export type ChoiceAnswer =
  | { picks: string[] }
  | { places: { id: string; cardIds: string[] }[] }
  | { decline: true };

export interface SeatView {
  /** The latest log lines, oldest first; the other player's secrets are left out. */
  log: LogLine[];
  /** What happened lately, oldest first, for sounds and effects. */
  cues: Cue[];
  seat: Seat;
  stateId: number;
  turn: number;
  turnSeat?: Seat;
  phase?: string;
  step?: string;
  actor?: Seat;
  winner?: Seat;
  players: Record<Seat, PlayerView>;
  actions?: ActionView[];
  choices: ChoiceView[];
  canPassTurn: boolean;
  pendingSourceIds: string[];
}

export interface MatchSnapshot {
  /** One view per person at the table (both on the same device). */
  views: Partial<Record<Seat, SeatView>>;
  /** Card info for definition ids the client has not been sent yet. */
  cards: Record<string, CardInfo>;
  /** The engine refused the last action (it is re-validated on every move). */
  rejection?: string;
}

export type WorkerRequest =
  | { id: number; type: "decks" }
  | { id: number; type: "checkDeck"; text: string }
  | { id: number; type: "start"; decks: [string, string]; seats: [SeatSetup, SeatSetup] }
  | { id: number; type: "act"; seat: Seat; index: number; stateId: number }
  | { id: number; type: "alterHand"; seat: Seat; cardIds: string[]; stateId: number }
  | { id: number; type: "choose"; seat: Seat; choiceId: string; answer: ChoiceAnswer; stateId: number }
  | { id: number; type: "pass"; seat: Seat }
  | { id: number; type: "concede"; seat: Seat }
  | { id: number; type: "end" };

export type WorkerMessage =
  | { type: "snapshot"; snapshot: MatchSnapshot }
  | { type: "result"; id: number; value: unknown }
  | { type: "error"; id: number; message: string };
