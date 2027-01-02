// What one seat sees, built only from the engine's projection for that seat.
// Plain JSON so it survives postMessage; the client renders it as-is and never
// derives game state from it.
import { projectStateForSeat } from "../src/projection.ts";
import type { MatchSeat, ProjectedCard, ProjectedPlayerState } from "../src/types.ts";
import { SEATS, seatOf, type OnePieceSession, type Seat } from "./session.ts";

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
  actor: Seat | undefined;
  ended: boolean;
  winner: Seat | undefined;
  endReason: string | null;
  players: Record<Seat, PlayerView>;
  battle: { step: string; attackerId: string; targetId: string; blockerId: string | null; attackPower: number; defensePower: number; counter: number } | null;
  prompt: PromptView | null;
  actions: ActionView[];
  /** The latest log lines. `{player_one}` and `{player_two}` stand for the players' names, `seat` is the player a line is about. */
  log: { id: string; turn: number; seat?: Seat; text: string }[];
  /** What happened lately, oldest first. */
  cues: Cue[];
  /** Card numbers whose effect the engine could not play in this match. */
  skipped: string[];
}

const card = (c: ProjectedCard): CardView => ({ id: c.instanceId, cardId: c.cardId, rested: c.rested, attachedDon: c.attachedDon, power: c.power, cost: c.cost });

const player = (p: ProjectedPlayerState): PlayerView => ({
  seat: seatOf(p.seat),
  name: p.playerName,
  leader: card(p.leader),
  characters: p.characters.map((c) => (c ? card(c) : null)),
  stage: p.stage ? card(p.stage) : null,
  hand: p.hand.map(card),
  handCount: p.handCount,
  life: p.life.map(card),
  deckCount: p.deckCount,
  trash: p.trash.map(card),
  don: { active: p.activeDon, rested: p.restedDon, deck: p.donDeckCount },
});

export function seatView(session: OnePieceSession, seat: Seat): SeatView {
  const viewer: MatchSeat = seat === "player_one" ? "south" : "north";
  const state = session.state;
  const view = projectStateForSeat(state, viewer);
  const prompt = session.prompt(seat);
  const actor = session.actor();
  const players = Object.fromEntries(SEATS.map((each) => [each, player(view.players[each === "player_one" ? "south" : "north"])])) as Record<Seat, PlayerView>;
  return {
    seat,
    stateId: session.stateId,
    status: view.status,
    phase: view.phase,
    turn: view.turnNumber,
    turnSeat: seatOf(view.activeSeat),
    actor,
    ended: session.ended(),
    winner: session.winner(),
    endReason: view.finishReason,
    players,
    battle: view.battle && {
      step: view.battle.step,
      attackerId: view.battle.attackerId,
      targetId: view.battle.targetId,
      blockerId: view.battle.blockerId,
      attackPower: view.battle.attackPower,
      defensePower: view.battle.defensePower,
      counter: view.battle.counterTotal,
    },
    prompt: prompt
      ? {
          kind: prompt.choiceKind ?? prompt.kind,
          title: prompt.label,
          text: prompt.details,
          sourceCardId: prompt.sourceCardId,
          options: prompt.options
            .filter((option) => option.enabled !== false)
            .map(({ id, label }) => ({ id, label, ...(state.cards[id] ? { cardId: state.cards[id]!.cardId } : {}) })),
          min: prompt.minSelections,
          max: prompt.maxSelections,
        }
      : null,
    actions: actor === seat ? session.actions(seat).map(({ command, label, sourceId, targetId }, index) => ({
            index,
            kind: command.type,
            label,
            sourceId,
            targetId: command.type === "chooseFirstPlayer" ? seatOf(command.firstPlayer) : targetId,
            ...(command.type === "chooseJoKenPo" ? { option: command.choice } : {}),
          })) : [],
    log: view.logs.slice(-80).map((entry) => {
      const text = SEATS.reduce((line, each) => line.replaceAll(players[each].name, `{${each}}`), entry.message);
      return { id: entry.id, turn: entry.turn, seat: SEATS.find((each) => text.startsWith(`{${each}}`)), text };
    }),
    cues: session.cues,
    skipped: [...new Set(state.capabilityHistory.map((issue) => issue.sourceCardId).filter((id): id is string => id !== null))],
  };
}
