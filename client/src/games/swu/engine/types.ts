// Shapes the Star Wars: Unlimited engine bundle (games/swu/overlay) hands the
// client: forceteki's per-player state summary, which Karabast's own client
// renders. Only the fields the table reads are typed; the client renders them
// as-is and never derives game state from them.

import type { Cue } from "../../shared/hud/cues";

export type Seat = "player_one" | "player_two";
export const SEATS: readonly Seat[] = ["player_one", "player_two"];
export const PLAYER_ID: Record<Seat, "p1" | "p2"> = { player_one: "p1", player_two: "p2" };

export type SeatSetup = { kind: "human" } | { kind: "bot" };

export interface LeaderOption {
  setCode: string;
  title: string;
  subtitle: string;
  aspects: string[];
}

/** One card's printed text, from the card data, keyed by the card's `id`. */
export interface CardInfo {
  id: string;
  title: string;
  subtitle: string | null;
  cost: number | null;
  power: number | null;
  hp: number | null;
  text: string | null;
  deployBox: string | null;
  epicAction: string | null;
  traits: string[];
  keywords: string[];
  aspects: string[];
  types: string[];
  arena: string | null;
  /** Links to the card's picture and, for a leader, its deployed side. */
  image?: string | null;
  backImage?: string | null;
}

/** A card as forceteki summarizes it; hidden cards carry only zone and owner. */
export interface CardView {
  uuid?: string;
  id?: string;
  name?: string;
  type?: string;
  printedType?: string;
  zone: string;
  controllerId: string;
  ownerId: string;
  aspects?: string[];
  power?: number;
  hp?: number;
  damage?: number;
  exhausted?: boolean;
  selectable?: boolean;
  selected?: boolean;
  sentinel?: boolean;
  isAttacker?: boolean;
  isDefender?: boolean;
  unimplemented?: boolean;
  upgrades?: CardView[];
  capturedUnits?: CardView[];
  epicActionSpent?: boolean;
  epicDeployActionSpent?: boolean;
}

export interface PromptButton {
  text: string;
  arg: string;
  uuid?: string;
  method?: string;
  disabled?: boolean;
}

export interface DisplayCard {
  cardUuid: string;
  setId?: { set: string; number: number };
  internalName?: string;
  selectionState?: "selectable" | "selected" | "unselectable" | "invalid" | "viewOnly";
  displayText?: string;
  /** Added by the session: the card's name and id, for showing it. */
  name?: string;
  id?: string;
}

export interface PromptState {
  menuTitle?: string;
  promptTitle?: string;
  promptUuid?: string;
  promptType?: string;
  buttons?: PromptButton[];
  displayCards?: DisplayCard[];
  perCardButtons?: PromptButton[];
  dropdownListOptions?: string[];
  selectNumber?: { min: number; max: number };
  distributeAmongTargets?: { type: string; amount: number; canDistributeLess?: boolean; maxTargets?: number; isIndirectDamage?: boolean };
}

export interface PlayerView {
  id: "p1" | "p2";
  name: string;
  hasInitiative: boolean;
  availableResources: number;
  numCardsInDeck: number;
  leaders: CardView[];
  base: CardView;
  promptState: PromptState;
  isActionPhaseActivePlayer: boolean;
  forceToken?: { active: boolean };
  cardPiles: {
    hand: CardView[];
    resources: CardView[];
    groundArena: CardView[];
    spaceArena: CardView[];
    discard: CardView[];
    capturedZone?: CardView[];
    outsideTheGame?: CardView[];
    credits?: CardView[];
  };
}

/** A log entry: text and references to players and cards, joined for display. */
export type LogPart = string | number | { name?: string; type?: string } | LogPart[];
export interface LogMessage {
  message: LogPart | LogPart[];
}

export interface SeatView {
  seat: Seat;
  players: Record<"p1" | "p2", PlayerView>;
  phase: string;
  initiativeClaimed: boolean;
  newMessages: LogMessage[];
  /** What happened lately, oldest first, for sounds and effects. */
  cues: Cue[];
  winner?: Seat;
  ended: boolean;
  endReason: string | null;
  actors: Seat[];
}

/** One answer, in the shape of the Karabast client's commands; the engine checks it. */
export type SwuAction =
  | { type: "card"; uuid: string }
  | { type: "button"; arg: string; uuid?: string; method?: string }
  | { type: "value"; value: string | number }
  | { type: "perCard"; arg: string; cardUuid: string; method?: string }
  | { type: "distribute"; values: { uuid: string; amount: number }[] };

export interface MatchSnapshot {
  views: Partial<Record<Seat, SeatView>>;
  cards: Record<string, CardInfo>;
  rejection?: string;
}

export type WorkerRequest =
  | { id: number; type: "leaders" }
  | { id: number; type: "checkDeck"; text: string }
  | {
      id: number;
      type: "start";
      leaders: [string | null, string | null];
      /** SWUDB JSON decklists; a seat without one plays a random deck for its leader. */
      decks: [string | null, string | null];
      names: [string, string];
      seats: [SeatSetup, SeatSetup];
    }
  | { id: number; type: "act"; seat: Seat; action: SwuAction }
  | { id: number; type: "concede"; seat: Seat }
  | { id: number; type: "end" };

export type WorkerMessage =
  | { type: "snapshot"; snapshot: MatchSnapshot }
  | { type: "result"; id: number; value: unknown }
  | { type: "error"; id: number; message: string };
