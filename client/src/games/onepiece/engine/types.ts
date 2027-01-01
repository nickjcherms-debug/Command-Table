// Shapes the One Piece engine bundle (games/onepiece/overlay) hands the client.
// They mirror overlay/view.ts, overlay/decks.ts and build.mjs's card records;
// the client renders them as-is.

import type { Cue } from "../../shared/hud/cues";
import type { LogLine } from "../../shared/hud/MatchLog";

export type Seat = "player_one" | "player_two";
export const SEATS: readonly Seat[] = ["player_one", "player_two"];

export type BotLevel = "easy" | "normal" | "hard";
export type SeatSetup = { kind: "human" } | { kind: "bot"; level: BotLevel };

export interface PrebuiltDeck {
  id: string;
  name: string;
  leaderId: string;
}

export interface CardInfo {
  id: string;
  name: string;
  type: "leader" | "character" | "event" | "stage";
  colors: string[];
  cost?: number;
  power?: number;
  counter?: number;
  life?: number;
  traits?: string[];
  text: string;
  image: string | null;
  /** False when the card has text the engine has no effects for. */
  playable: boolean;
}

export interface CardView {
  /** Instance id; null while this seat may not see the card. */
  id: string | null;
  /** Card number; look it up in the card database. */
  cardId: string | null;
  rested: boolean;
  attachedDon: number;
  power: number | null;
  cost: number | null;
}

export interface PlayerView {
  seat: Seat;
  name: string;
  leader: CardView;
  /** Always the five Character slots, empty ones null. */
  characters: (CardView | null)[];
  stage: CardView | null;
  hand: CardView[];
  handCount: number;
  life: CardView[];
  deckCount: number;
  trash: CardView[];
  don: { active: number; rested: number; deck: number };
}

export interface ActionView {
  index: number;
  kind: string;
  label: string;
  sourceId?: string;
  /** Attack target, or the seat picked to go first. */
  targetId?: string;
  /** The hand thrown for rock-paper-scissors. */
  option?: string;
}

/** The choice the engine waits on from this seat, in its own wording. */
export interface PromptView {
  kind: string;
  title: string;
  text: string;
  sourceCardId: string | null;
  options: { id: string; label: string; cardId?: string }[];
  min: number;
  max: number;
}

export interface SeatView {
  seat: Seat;
  stateId: number;
  status: string;
  phase: string;
  turn: number;
  turnSeat: Seat;
  actor?: Seat;
  ended: boolean;
  winner?: Seat;
  endReason: string | null;
  players: Record<Seat, PlayerView>;
  battle: { step: string; attackerId: string; targetId: string; blockerId: string | null; attackPower: number; defensePower: number; counter: number } | null;
  prompt: PromptView | null;
  actions: ActionView[];
  /** The latest log lines, oldest first. */
  log: LogLine[];
  /** What happened lately, oldest first, for sounds and effects. */
  cues: Cue[];
  /** Card numbers whose effect the engine could not play in this match. */
  skipped: string[];
}

/** The answer to a PromptView: one option, or the picked (or ordered) ids. */
export interface PromptAnswer {
  optionId?: string;
  selectedIds?: string[];
}

export interface MatchSnapshot {
  /** One view per person at the table (both on the same device). */
  views: Partial<Record<Seat, SeatView>>;
  /** Card info for card numbers the client has not been sent yet. */
  cards: Record<string, CardInfo>;
  /** The engine refused the last action, or the AI stopped. */
  rejection?: string;
}

export type WorkerRequest =
  | { id: number; type: "decks" }
  | { id: number; type: "checkDeck"; text: string }
  | { id: number; type: "start"; decks: [string, string]; seats: [SeatSetup, SeatSetup] }
  | { id: number; type: "act"; seat: Seat; index: number; stateId: number }
  | { id: number; type: "answer"; seat: Seat; answer: PromptAnswer; stateId: number }
  | { id: number; type: "concede"; seat: Seat }
  | { id: number; type: "end" };

export type WorkerMessage =
  | { type: "snapshot"; snapshot: MatchSnapshot }
  | { type: "result"; id: number; value: unknown }
  | { type: "error"; id: number; message: string };
