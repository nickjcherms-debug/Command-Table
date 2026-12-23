// What one seat may see and do, as plain data for the client to render. All
// game values come from the engine's projection for that seat; the client
// formats them and never derives game state itself.
import { cardInfo } from "./cards";
import { DEFAULT_LORE_TO_WIN } from "#lorcana-game-state-check";
import type { Choice } from "./choice";
import { SEATS, type LorcanaAction, type LorcanaSession, type Seat } from "./session";

export interface CardView {
  id: string;
  /** Undefined for a card this seat cannot see (the other hand, a deck). */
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
  /** Lore this player needs to win: 20 unless a card in play raises it. */
  loreToWin: number;
  inkAvailable: number;
  inkTotal: number;
  deckCount: number;
  handCount: number;
  /** Cards in hand: faces for the viewing seat, backs for the other. */
  hand: CardView[];
  play: CardView[];
  inkwell: CardView[];
  discard: CardView[];
}

export interface ActionView {
  /** Index into the decision's actions, sent back to `act`. */
  index: number;
  family: LorcanaAction["family"];
  /** The card the action is about (the card played, the quester, the attacker, the effect's source). */
  cardId?: string;
  /** Chosen cards or players for the action, in the engine's order. */
  targetIds: string[];
  /** How a card is paid for when not with ink: "sing", "singTogether", "shift", "free", … */
  payment?: string;
  /** Characters or cards that pay an alternative cost (singers, shift base, …). */
  paymentCardIds: string[];
  abilityIndex?: number;
  choiceIndex?: number;
  /** What the card says for that choice. */
  choiceLabel?: string;
  /** For a "may" effect: false declines it. */
  resolveOptional?: boolean;
  /** Mulligan: the cards put back. */
  mulliganIds?: string[];
  /** Choosing who goes first. */
  firstPlayer?: Seat;
}

/** An open question, with every card it is about (some are in no zone the table shows). */
export interface ChoiceView extends Choice {
  cards: CardView[];
}

export interface SeatView {
  seat: Seat;
  stateId: number;
  turn: number;
  turnSeat?: Seat;
  phase?: string;
  step?: string;
  /** Whose decision the engine is waiting on. */
  actor?: Seat;
  winner?: Seat;
  players: Record<Seat, PlayerView>;
  /** This seat's legal actions, when it is this seat's decision. */
  actions?: ActionView[];
  /** What the engine asks this seat, when it is this seat's decision. */
  choices: ChoiceView[];
  canPassTurn: boolean;
  /** Pending effects waiting on this seat, with their source cards. */
  pendingSourceIds: string[];
}

type ProjectedCard = {
  id: string;
  definitionId?: string;
  exerted?: boolean;
  drying?: boolean;
  damage?: number;
  strength?: number;
  willpower?: number;
  lore?: number;
  playCost?: number;
  keywords?: string[];
  atLocationId?: string;
  cardsUnder?: string[];
};

function cardView(card: ProjectedCard | undefined, id: string): CardView {
  if (!card?.definitionId) return { id, exerted: false, drying: false, damage: 0, keywords: [], cardsUnder: 0 };
  // The projection omits a stat the engine has not modified; the printed value applies.
  const printed = cardInfo(card.definitionId);
  return {
    id,
    definitionId: card.definitionId,
    exerted: Boolean(card.exerted),
    drying: Boolean(card.drying),
    damage: card.damage ?? 0,
    strength: card.strength ?? printed?.strength,
    willpower: card.willpower ?? printed?.willpower,
    lore: card.lore ?? printed?.lore,
    cost: card.playCost ?? printed?.cost,
    keywords: card.keywords ?? [],
    atLocationId: card.atLocationId,
    cardsUnder: card.cardsUnder?.length ?? 0,
  };
}

function actionView(action: LorcanaAction, index: number, sourceOf: (id: string) => string | undefined): ActionView {
  const ids = (targets: readonly string[] | undefined) => [...(targets ?? [])].map(String);
  const base = { index, family: action.family, targetIds: [] as string[], paymentCardIds: [] as string[] };
  switch (action.family) {
    case "chooseWhoGoesFirst":
      return { ...base, firstPlayer: action.firstPlayerId as Seat };
    case "alterHand":
      return { ...base, mulliganIds: ids(action.cardsToMulligan) };
    case "resolveBag":
      return { ...base, cardId: sourceOf(action.bagId), targetIds: ids(action.targets), choiceIndex: action.choiceIndex, resolveOptional: action.resolveOptional };
    case "resolveEffect":
      return { ...base, cardId: sourceOf(action.effectId), targetIds: ids(action.targets), choiceIndex: action.choiceIndex, resolveOptional: action.resolveOptional };
    case "putCardIntoInkwell":
    case "quest":
      return { ...base, cardId: action.cardId };
    case "playCard": {
      const cost = action.cost;
      const view = { ...base, cardId: action.cardId, targetIds: ids(action.targets), choiceIndex: action.choiceIndex, resolveOptional: action.resolveOptional };
      if (typeof cost === "string") return cost === "standard" ? view : { ...view, payment: cost };
      const record = cost as Record<string, unknown>;
      const payers = [record.singer, ...((record.singers as string[]) ?? []), record.shiftTarget, record.sacrificeTarget]
        .filter((id): id is string => typeof id === "string");
      return { ...view, payment: record.cost === "standard" ? undefined : String(record.cost), paymentCardIds: payers };
    }
    case "activateAbility":
      return { ...base, cardId: action.cardId, abilityIndex: action.abilityIndex, targetIds: ids(action.targets), choiceIndex: action.choiceIndex };
    case "challenge":
      return { ...base, cardId: action.attackerId, targetIds: [action.defenderId] };
    case "moveCharacterToLocation":
      return { ...base, cardId: action.characterId, targetIds: [action.locationId] };
  }
}

/** Everything `seat` may see and do now. */
export function seatView(session: LorcanaSession, seat: Seat): SeatView {
  const board = session.board(seat) as unknown as {
    stateID: number;
    turnNumber: number;
    turnPlayer: string | null;
    phase?: string;
    step?: string | null;
    players: Record<string, { lore: number; deckCount: number; handCount: number; hand: string[]; play: string[]; inkwell: string[]; discard: string[] }>;
    cards: Record<string, ProjectedCard>;
    pendingEffects: { id: string; sourceId?: string }[];
    bagEffects: { id: string; sourceId?: string; chooserId: string }[];
  };
  const sources = new Map<string, string | undefined>();
  for (const effect of [...board.pendingEffects, ...board.bagEffects]) sources.set(effect.id, effect.sourceId);
  const zone = (ids: string[]) => ids.map((id) => cardView(board.cards[id], id));
  const loreToWin = (session.server.getGameState() as { loreToWin?: Record<string, number> }).loreToWin;
  const players = {} as Record<Seat, PlayerView>;
  for (const owner of SEATS) {
    const p = board.players[owner]!;
    players[owner] = {
      seat: owner,
      lore: p.lore,
      loreToWin: loreToWin?.[owner] ?? DEFAULT_LORE_TO_WIN,
      inkAvailable: session.server.getAvailableInk(owner),
      inkTotal: session.server.getTotalInk(owner),
      deckCount: p.deckCount,
      handCount: p.handCount,
      hand: zone(p.hand),
      play: zone(p.play),
      inkwell: zone(p.inkwell),
      discard: zone(p.discard),
    };
  }
  const decision = session.decision(seat);
  return {
    seat,
    stateId: board.stateID,
    turn: board.turnNumber,
    turnSeat: (board.turnPlayer ?? undefined) as Seat | undefined,
    phase: board.phase,
    step: board.step ?? undefined,
    actor: session.actor(),
    winner: session.winner(),
    players,
    actions: decision?.actions.map((action, index) => ({
      ...actionView(action, index, (id) => sources.get(id)),
      choiceLabel: "choiceIndex" in action ? decision.labels.get(action) : undefined,
    })),
    choices: (decision?.choices ?? []).map((choice) => {
      const ids = new Set([choice.sourceId, ...choice.candidates.flat(), ...(choice.looked?.cardIds ?? [])]);
      const cards = [...ids].filter((id) => !(id in players)).map((id) => {
        // The board does not always show this seat a card it may choose from a deck or looks at.
        return cardView(!board.cards[id]?.definitionId ? { id, definitionId: session.server.getCardDefinitionByInstanceId(id as never).id } : board.cards[id], id);
      });
      return { ...choice, cards };
    }),
    canPassTurn: decision?.canPassTurn ?? false,
    pendingSourceIds: board.bagEffects
      .filter((effect) => effect.chooserId === seat && effect.sourceId)
      .map((effect) => effect.sourceId!),
  };
}
