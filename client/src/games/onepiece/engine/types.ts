export type CardType = "Leader" | "Character" | "Event" | "Stage";
export type Color = "Red" | "Blue" | "Green" | "Purple" | "Black" | "Yellow";
export type Phase = "Mulligan" | "Refresh" | "Draw" | "DON" | "Main" | "End" | "Blocker" | "Counter" | "Finished";
export type Seat = 0 | 1;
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
export type CardInstance = { instanceId: string; cardId: string; rested: boolean; attachedDon: number; enteredTurn: number };
export interface PlayerState {
  name: string;
  leader: CardInstance;
  deck: string[];
  hand: string[];
  life: string[];
  characters: CardInstance[];
  trash: string[];
  don: { total: number; ready: number; rested: number };
  mulliganed: boolean;
}
export type AttackTarget = { kind: "leader" } | { kind: "character"; instanceId: string };
export type GameAction =
  | { type: "keep"; seat: Seat }
  | { type: "mulligan"; seat: Seat }
  | { type: "advance"; seat: Seat }
  | { type: "play"; seat: Seat; cardId: string }
  | { type: "attachDon"; seat: Seat; target: "leader" | string }
  | { type: "attack"; seat: Seat; attacker: "leader" | string; target: AttackTarget }
  | { type: "block"; seat: Seat; characterId: string }
  | { type: "passBlock"; seat: Seat }
  | { type: "counter"; seat: Seat; cardId: string }
  | { type: "passCounter"; seat: Seat };
export interface BattleState {
  attackerSeat: Seat;
  attacker: "leader" | string;
  target: AttackTarget;
  counterPower: number;
}
/** The battle in progress as the table shows it. Every power is the engine's own figure. */
export interface BattleView {
  attackerSeat: Seat;
  attacker: CardInstance;
  target: AttackTarget;
  /** The leader or character being attacked (after any block). */
  defender: CardInstance;
  attackPower: number;
  /** The defender's power before counters. */
  defenderPower: number;
  counterPower: number;
  defensePower: number;
  /** attackPower − defensePower: above 0 the defense is that much short, 0 is a tie, below 0 it holds. */
  attackLead: number;
  /** Ties go to the attacker: true while attackPower >= defensePower. */
  attackerWins: boolean;
}
export interface GameLogEvent {
  key: string;
  data?: Record<string, string | number>;
}
export interface GameState {
  status: "setup" | "playing" | "finished";
  phase: Phase;
  turn: number;
  nextInstance: number;
  rng: number;
  firstSeat: Seat;
  activeSeat: Seat;
  players: [PlayerState, PlayerState];
  mulliganQueue: Seat[];
  battle: BattleState | null;
  winner: Seat | null;
  log: GameLogEvent[];
}
export interface PlayerView {
  name: string;
  leader: { card: CardInstance; power: number };
  deckCount: number;
  hand: string[] | null;
  handCount: number;
  lifeCount: number;
  characters: { card: CardInstance; power: number }[];
  trashCount: number;
  don: PlayerState["don"];
}
export interface GameSnapshot {
  viewer: Seat;
  status: GameState["status"];
  phase: Phase;
  turn: number;
  activeSeat: Seat;
  winner: Seat | null;
  players: [PlayerView, PlayerView];
  legalActions: GameAction[];
  log: GameLogEvent[];
  /** The battle being fought (blocker and counter steps), visible to both seats. */
  battle: BattleView | null;
}

export type OnePieceWorkerRequest =
  | { id: number; type: "start"; decks: [DeckList, DeckList]; firstSeat: Seat }
  | { id: number; type: "snapshot"; viewer: Seat }
  | { id: number; type: "submit"; action: GameAction }
  | { id: number; type: "close" };
export type OnePieceWorkerResponse =
  | { id: number; type: "result"; snapshot: GameSnapshot | null }
  | { id: number; type: "error"; message: string };
