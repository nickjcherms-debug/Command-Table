// What one seat sees: the engine's own projection for that seat (its hand,
// never the other hand or either deck), the seat's legal actions while it is
// that seat's decision, and the pending prompt it must answer. Plain JSON so it
// survives postMessage; the client renders it as-is.
import { projectStateForSeat } from "../src/index.ts";
import type { BattleState, PlayerView, ProjectedCard, ProjectedLogEntry, PromptOption } from "../src/types.ts";
import type { OnePieceSession, PromptAnswer, Seat } from "./session.ts";

export interface ActionView {
  index: number;
  type: string;
  label: string;
  sourceId?: string;
  /** The attack target, for attacks (one action per target). */
  targetId?: string;
  /** The target's name as the engine shows it to this seat. */
  targetName?: string;
}

export interface PromptView {
  id: string;
  label: string;
  details: string;
  choiceKind: string | null;
  options: PromptOption[];
  minSelections: number;
  maxSelections: number;
}

export interface SeatView {
  seat: Seat;
  stateId: number;
  status: PlayerView["status"];
  turn: number;
  phase: string;
  activeSeat: Seat;
  actor?: Seat;
  winner?: Seat;
  finishReason: string | null;
  ended: boolean;
  players: PlayerView["players"];
  battle: BattleState | null;
  /** This seat's legal actions, only while it is this seat's decision and no prompt is pending. */
  actions: ActionView[];
  /** The question this seat must answer now, if any. */
  prompt: PromptView | null;
  /** The last few log lines the engine shows this seat. */
  log: ProjectedLogEntry[];
}

export type { ProjectedCard };

export function seatView(session: OnePieceSession, seat: Seat): SeatView {
  const view = projectStateForSeat(session.state, seat);
  const actor = session.actor();
  const pending = session.prompt();
  const prompt = pending && pending.seat === seat ? pending : undefined;
  return {
    seat,
    stateId: session.stateId(),
    status: view.status,
    turn: view.turnNumber,
    phase: String(view.phase),
    activeSeat: view.activeSeat,
    ...(actor ? { actor } : {}),
    ...(view.winner ? { winner: view.winner } : {}),
    finishReason: view.finishReason ?? null,
    ended: session.ended(),
    players: view.players,
    battle: view.battle,
    actions:
      actor === seat && !pending
        ? session.moves(seat).map((move, index) => {
            const target = move.targetId ? visibleCard(view, move.targetId) : undefined;
            return {
              index,
              type: move.type,
              label: move.label,
              ...(move.sourceId ? { sourceId: move.sourceId } : {}),
              ...(move.targetId ? { targetId: move.targetId } : {}),
              ...(target?.name ? { targetName: target.name } : {}),
            };
          })
        : [],
    prompt: prompt
      ? {
          id: prompt.id,
          label: prompt.label,
          details: prompt.details,
          choiceKind: prompt.choiceKind,
          options: prompt.options.map((option) => ({ ...option })),
          minSelections: prompt.minSelections,
          maxSelections: prompt.maxSelections,
        }
      : null,
    log: view.logs.slice(-12),
  };
}

function visibleCard(view: PlayerView, instanceId: string): ProjectedCard | undefined {
  for (const player of Object.values(view.players)) {
    for (const card of [player.leader, player.stage, ...player.characters, ...player.hand, ...player.trash]) {
      if (card && card.instanceId === instanceId) return card;
    }
  }
  return undefined;
}

/** The simplest valid answer to a prompt (for smoke tests): the first option, or the minimum selection. */
export function firstAnswer(prompt: PromptView): PromptAnswer {
  const enabled = prompt.options.filter((option) => option.enabled !== false);
  if (prompt.choiceKind === "selectCards" || prompt.choiceKind === "selectTargets" || prompt.choiceKind === "costPayment") {
    return { selectedIds: enabled.slice(0, Math.max(prompt.minSelections, prompt.choiceKind === "costPayment" ? 1 : 0)).map((option) => option.id) };
  }
  if (prompt.choiceKind === "orderCards") return { selectedIds: enabled.map((option) => option.id) };
  return { optionId: enabled[0]?.id };
}
