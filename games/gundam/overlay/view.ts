// What one seat sees, built only from the engine's board projection for that
// seat (hands visible to their owner only; decks, resource decks and shields
// as counts). Plain JSON so it survives postMessage; the client renders it
// as-is and never derives game state from it.
import type { GundamBotCandidate, GundamRuntimeCard } from "@tcg/gundam-engine";
import type { GundamSession, Seat } from "./session.ts";
import { SEATS } from "./session.ts";

export interface CardView {
  id: string;
  /** Card number; look it up in gundam-cards.json. */
  cardId: string;
  exhausted: boolean;
  damage: number;
  ap?: number;
  hp?: number;
  /** Instance id of the paired pilot, if any. */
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

export interface ActionView {
  index: number;
  /** The engine's move family (deployUnit, enterBattle, passTurn, ...). */
  kind: GundamBotCandidate["family"];
  /** Card instance ids the action names, in the order the engine lists them. */
  cardIds: string[];
  /** Attack target: a unit instance id, or "direct" for an attack on the player. */
  target?: string;
  /** Setup choices: the seat picked to go first, or whether to redraw. */
  firstSeat?: Seat;
  redraw?: boolean;
  /** Effect answers: yes/no to an optional effect, or the engine's label for the option chosen. */
  optional?: boolean;
  option?: string;
}

/** The choice the engine is waiting on from this seat, with its own wording. */
export interface PromptView {
  kind: string;
  text: string;
  /** Card number of the card whose effect asks. */
  sourceCardId?: string;
}

export interface SeatView {
  seat: Seat;
  stateId: number;
  turn: number;
  phase: string;
  step: string;
  activeSeat: Seat | undefined;
  turnSeat: Seat | undefined;
  actor: Seat | undefined;
  winner: Seat | undefined;
  ended: boolean;
  endReason: string | null;
  players: Record<Seat, PlayerView>;
  combat: { stage: string; attacker: string; attackerSeat: Seat | undefined; target: string; blocker?: string } | null;
  /** Instance id -> card number for every card this seat can identify. */
  known: Record<string, string>;
  prompt: PromptView | null;
  /** This seat's legal actions, only while it is this seat's decision. */
  actions: ActionView[];
}

function actionView(
  candidate: GundamBotCandidate,
  index: number,
  seatOf: (id: string) => Seat | undefined,
  optionLabel: (index: number) => string | undefined,
): ActionView {
  const base = { index, kind: candidate.family };
  const ids = (...values: (string | readonly string[] | undefined)[]) =>
    values.flatMap((value) => (value === undefined ? [] : typeof value === "string" ? [value] : [...value]));
  switch (candidate.family) {
    case "deployUnit":
    case "deployBase":
    case "playCommand":
      return { ...base, cardIds: ids(candidate.cardId, candidate.targets) };
    case "activateAbility":
      return { ...base, cardIds: ids(candidate.cardId, candidate.targets) };
    case "assignPilot":
      return { ...base, cardIds: ids(candidate.pilotId, candidate.unitId) };
    case "playCommandAsPilot":
      return { ...base, cardIds: ids(candidate.cardId, candidate.unitId) };
    case "enterBattle":
      return { ...base, cardIds: ids(candidate.attackerId, candidate.target === "direct" ? undefined : candidate.target), target: candidate.target };
    case "declareBlock":
      return { ...base, cardIds: [candidate.blockerId] };
    case "resolveEffect": {
      const optional = Object.values(candidate.optionalAnswers ?? {})[0];
      const chosen = Object.values(candidate.chooseOneAnswers ?? {})[0];
      const option = chosen === undefined ? undefined : optionLabel(chosen);
      return {
        ...base,
        cardIds: ids(candidate.targets),
        ...(optional !== undefined ? { optional } : {}),
        ...(option !== undefined ? { option } : {}),
      };
    }
    case "discardToHandLimit":
      return { ...base, cardIds: [...candidate.cardIds] };
    case "chooseFirstPlayer":
      return { ...base, cardIds: [], firstSeat: seatOf(candidate.playerId) };
    case "alterHand":
      return { ...base, cardIds: [], redraw: candidate.wantsRedraw };
    default:
      return { ...base, cardIds: [] };
  }
}

export function seatView(session: GundamSession, seat: Seat): SeatView {
  const board = session.runtime.getBoardView({ role: "player", playerId: session.playerId(seat) });
  const status = session.runtime.getState().ctx.status;
  const known: Record<string, string> = {};
  const definitions = session.runtime.getCardReadAPI();
  const card = (c: GundamRuntimeCard): CardView => {
    // Tokens (the EX Base) carry a per-player instance id; their card number is on the definition.
    const def = definitions.getDefinition(c.instanceId) as { cardNumber?: string; ap?: number; hp?: number } | undefined;
    const cardId = def?.cardNumber ?? c.definitionId;
    known[c.instanceId] = cardId;
    return {
      id: c.instanceId,
      cardId,
      exhausted: c.exhausted,
      damage: c.damage,
      // AP and HP only for cards that print them (units, bases), not resources or commands.
      ...(c.effectiveAp !== undefined && typeof def?.ap === "number" ? { ap: c.effectiveAp } : {}),
      ...(c.effectiveHp !== undefined && typeof def?.hp === "number" ? { hp: c.effectiveHp } : {}),
      ...(c.pilotId ? { pilotId: c.pilotId } : {}),
      keywords: c.keywords,
    };
  };

  const players = {} as Record<Seat, PlayerView>;
  for (const each of SEATS) {
    const p = board.players[session.playerId(each)];
    if (!p) throw new Error(`The engine has no player for ${each}`);
    players[each] = {
      seat: each,
      handCount: p.handCount,
      deckCount: p.deckCount,
      resourceDeckCount: p.resourceDeckCount,
      trashCount: p.trashCount,
      shieldCount: p.shieldCount,
      resourceCount: p.resourceCount,
      hand: (p.hand ?? []).map(card),
      battlefield: p.battlefield.map(card),
      base: p.baseSection.map(card),
      resources: p.resourceArea.map(card),
    };
  }

  const combat = board.pendingCombat;
  const pending = board.pendingChoice?.controllerId === session.playerId(seat) ? board.pendingChoice : undefined;
  const options = pending?.kind === "chooseOne" ? pending.options : [];
  const sourceCardId = pending && "sourceCardId" in pending ? session.runtime.getCardReadAPI().getDefinition(pending.sourceCardId)?.cardNumber : undefined;
  const actor = session.actor();
  const seatOf = (id: string | undefined) => session.seatOf(id);
  return {
    seat,
    stateId: board.stateId,
    turn: board.turn ?? 0,
    phase: board.phase ?? "",
    step: board.step ?? "",
    activeSeat: seatOf(board.activePlayer),
    turnSeat: seatOf(board.turnPlayer),
    actor,
    winner: seatOf(board.winner),
    ended: session.ended(),
    endReason: status.winReason ?? null,
    players,
    combat: combat
      ? {
          stage: combat.stage,
          attacker: combat.attackerId,
          attackerSeat: seatOf(combat.attackerPlayerId),
          target: combat.target,
          ...(combat.blockerId ? { blocker: combat.blockerId } : {}),
        }
      : null,
    known,
    prompt: pending ? { kind: pending.kind, text: pending.prompt, ...(sourceCardId ? { sourceCardId } : {}) } : null,
    actions:
      actor === seat
        ? session.candidates(seat).map((c, i) => actionView(c, i, seatOf, (n) => options.find((o) => o.index === n)?.label))
        : [],
  };
}
