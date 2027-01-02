// Shapes the Gundam engine bundle (games/gundam/overlay) hands the client.
// They mirror overlay/view.ts; the client renders them as-is.

import type { Cue } from "../../shared/hud/cues";
import type { LogLine } from "../../shared/hud/MatchLog";

export type Seat = "player_one" | "player_two";
export const SEATS: readonly Seat[] = ["player_one", "player_two"];

export type BotLevel = "easy" | "normal" | "hard";
export type SeatSetup = { kind: "human" } | { kind: "bot"; level: BotLevel };

/** One card from gundam-cards.json (games/gundam/build.mjs `buildCardDatabase`). */
export interface CardInfo {
  id: string;
  name: string;
  type: string;
  text: string;
  level?: number;
  cost?: number;
  ap?: number;
  hp?: number;
  color?: string;
  traits: string[];
  set: string;
  image: string | null;
  legality: string;
  scripted: boolean;
}

export interface CardView {
  id: string;
  cardId: string;
  exhausted: boolean;
  damage: number;
  ap?: number;
  hp?: number;
  pilotId?: string;
  keywords: string[];
}

export interface PlayerView {
  seat: Seat;
  handCount: number;
  deckCount: number;
  resourceDeckCount: number;
  trashCount: number;
  shieldCount: number;
  resourceCount: number;
  hand: CardView[];
  battlefield: CardView[];
  base: CardView[];
  resources: CardView[];
}

export type ActionKind =
  | "deployUnit"
  | "deployBase"
  | "playCommand"
  | "assignPilot"
  | "playCommandAsPilot"
  | "enterBattle"
  | "declareBlock"
  | "activateAbility"
  | "passBlock"
  | "passBattleAction"
  | "passActionStep"
  | "passTurn"
  | "resolveEffect"
  | "chooseFirstPlayer"
  | "alterHand"
  | "discardToHandLimit";

export interface ActionView {
  index: number;
  kind: ActionKind;
  cardIds: string[];
  target?: string;
  firstSeat?: Seat;
  redraw?: boolean;
  optional?: boolean;
  option?: string;
}

export interface PromptView {
  kind: string;
  text: string;
  sourceCardId?: string;
}

export interface SeatView {
  /** The latest log lines, oldest first; the other player's secrets are left out. */
  log: LogLine[];
  /** What happened lately, oldest first, for sounds and effects. */
  cues: Cue[];
  seat: Seat;
  stateId: number;
  turn: number;
  phase: string;
  step: string;
  activeSeat?: Seat;
  turnSeat?: Seat;
  actor?: Seat;
  winner?: Seat;
  ended: boolean;
  endReason: string | null;
  players: Record<Seat, PlayerView>;
  combat: { stage: string; attacker: string; attackerSeat?: Seat; target: string; blocker?: string } | null;
  known: Record<string, string>;
  prompt: PromptView | null;
  actions: ActionView[];
}

export interface MatchSnapshot {
  views: Partial<Record<Seat, SeatView>>;
  cards: Record<string, CardInfo>;
  rejection?: string;
}

export type WorkerRequest =
  | { id: number; type: "decks" }
  | { id: number; type: "checkDeck"; text: string }
  | { id: number; type: "start"; decks: [string, string]; seats: [SeatSetup, SeatSetup] }
  | { id: number; type: "act"; seat: Seat; index: number; stateId: number }
  | { id: number; type: "concede"; seat: Seat }
  | { id: number; type: "end" };

export type WorkerMessage =
  | { type: "snapshot"; snapshot: MatchSnapshot }
  | { type: "result"; id: number; value: unknown }
  | { type: "error"; id: number; message: string };
