// A local Lorcana match for Command Table: one authoritative LorcanaServer and
// one LorcanaClient per seat, joined by in-memory transports, the way the
// engine's own multiplayer harness wires them. Each seat reads only its own
// client's board projection, so hidden zones stay hidden. Bot seats act through
// the engine's automation on the server.
import {
  BEST_DECK_AWARE_LORE_RACE_STRATEGY_ID,
  DEFAULT_AUTOMATED_ACTION_STRATEGY_ID,
  LorcanaClient,
  LorcanaServer,
  createPlayerId,
  type LorcanaCard,
  type PlayerId,
} from "@tcg/lorcana-engine";
import { fromDeckToCardInstances, resolveLorcanaDeckListTextFromPool } from "@tcg/lorcana-cards";
import { getAllCardsSync, getLorcanaCardCatalogSync } from "@tcg/lorcana-cards/cards/sync";
import { createInMemoryTransportPair } from "#lorcana-core";
import { buildAutomatedActionMoveRequest } from "#lorcana-move-adapter";
import type { AutomatedActionCandidate } from "#lorcana-automation-types";
import { answerParams, firstAnswer, openChoices, openOptions, type Choice, type ChoiceAnswer } from "./choice";

/**
 * One legal action for a person, as the engine's planner enumerates it (costs
 * and options filled in), so the client never builds or validates a move itself.
 */
export type LorcanaAction = AutomatedActionCandidate;

export interface SeatDecision {
  /** Every legal action the engine enumerates for this seat right now, without targets. */
  actions: LorcanaAction[];
  /** How many actions the AI's planner found. */
  planned: number;
  /** The card's words for the actions that take one of its options. */
  labels: Map<LorcanaAction, string>;
  /** The engine's open questions to this seat: what to target, discard or arrange. */
  choices: Choice[];
  /** The seat may end its turn (main phase priority). */
  canPassTurn: boolean;
}

export type Seat = "player_one" | "player_two";
export const SEATS: readonly Seat[] = ["player_one", "player_two"];

export type BotLevel = "easy" | "normal" | "hard";
export type SeatConfig = { kind: "human" } | { kind: "bot"; level: BotLevel };

export interface SessionConfig {
  seed: string;
  /** Deck lists as text, one "N Card Name - Subtitle" per line. */
  decks: [string, string];
  seats: [SeatConfig, SeatConfig];
  /** Who chooses to go first. Defaults to a seeded pick. */
  goingFirst?: Seat;
}

export interface DeckCheck {
  cards: number;
  unresolved: string[];
  malformed: string[];
}

const BOT_STRATEGY: Record<BotLevel, string> = {
  easy: DEFAULT_AUTOMATED_ACTION_STRATEGY_ID,
  normal: DEFAULT_AUTOMATED_ACTION_STRATEGY_ID,
  hard: BEST_DECK_AWARE_LORE_RACE_STRATEGY_ID,
};

let cardPool: LorcanaCard[] | undefined;
function pool(): LorcanaCard[] {
  cardPool ??= getAllCardsSync() as LorcanaCard[];
  return cardPool;
}

/** Resolves a deck list against the engine's card pool. */
export function resolveDeck(deckText: string) {
  const result = resolveLorcanaDeckListTextFromPool(deckText, pool());
  return {
    entries: result.resolvedCards.map((c) => ({ cardId: c.cardId, qty: c.quantity, cardName: c.cardName })),
    check: {
      cards: result.cards.length,
      unresolved: result.diagnostics.unresolvedNames,
      malformed: result.diagnostics.malformedLines.map(String),
    } satisfies DeckCheck,
  };
}

// FNV-1a: a stable seeded coin flip for who chooses first.
function seededSeat(seed: string): Seat {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  return (h >>> 0) % 2 === 0 ? "player_one" : "player_two";
}

/**
 * The planner's list for a person. The planner fills in targets for the AI, a few
 * combinations at most; a person plays the card and the engine then asks, so the
 * same action with different targets is one action. Effects the engine already
 * asks about are left out: `choose` or `openOptions` answers them.
 */
function personActions(candidates: LorcanaAction[], asked: Set<string>): LorcanaAction[] {
  const actions = new Map<string, LorcanaAction>();
  for (const candidate of candidates) {
    if (asked.has("bagId" in candidate ? candidate.bagId : "effectId" in candidate ? candidate.effectId : "")) continue;
    const action = { ...candidate };
    if ("targets" in action) delete action.targets;
    if ("destinations" in action) delete action.destinations;
    const key = JSON.stringify(action);
    if (!actions.has(key)) actions.set(key, action);
  }
  return [...actions.values()];
}

export class LorcanaSession {
  readonly server: LorcanaServer;
  readonly clients: Record<Seat, LorcanaClient>;
  readonly config: SessionConfig;
  readonly deckChecks: [DeckCheck, DeckCheck];

  constructor(config: SessionConfig) {
    this.config = config;
    const players = SEATS.map((id) => ({ id: createPlayerId(id), name: id }));
    const decks = config.decks.map(resolveDeck);
    this.deckChecks = [decks[0]!.check, decks[1]!.check];
    const cardsMaps = fromDeckToCardInstances(
      SEATS.map((owner, i) => ({ owner, deck: decks[i]!.entries })),
    );
    const init = {
      seed: config.seed,
      players,
      goingFirst: createPlayerId(config.goingFirst ?? seededSeat(config.seed)),
      cardCatalog: getLorcanaCardCatalogSync(),
      cardsMaps,
    };
    this.server = new LorcanaServer(init);
    const clients = {} as Record<Seat, LorcanaClient>;
    for (const seat of SEATS) {
      const pair = createInMemoryTransportPair({ browserTransport: { mode: "sync" } });
      this.server.acceptConnection(seat, pair.server);
      clients[seat] = new LorcanaClient({
        ...init,
        transport: pair.client,
        role: "player",
        playerId: seat,
        identifier: seat,
        skipOptimisticState: true,
      });
    }
    this.clients = clients;
  }

  /** The seat the engine is waiting on: a chooser, a mulligan, a pending effect, or priority. */
  actor(): Seat | undefined {
    if (this.server.getWinner()) return undefined;
    return this.server.getCurrentActorId() as Seat | undefined;
  }

  isBot(seat: Seat): boolean {
    return this.config.seats[SEATS.indexOf(seat)]!.kind === "bot";
  }

  winner(): Seat | undefined {
    return this.server.getWinner() as Seat | undefined;
  }

  /** One bot action for the current actor, if that actor is a bot. */
  stepBot(): { acted: boolean; conceded: boolean } {
    const actor = this.actor();
    if (!actor || !this.isBot(actor)) return { acted: false, conceded: false };
    // The AI concedes over an effect its planner has no answer for: give the first answer that fits.
    const open = this.decision(actor);
    if (open?.planned === 0 && open.choices[0]) {
      return { acted: this.choose(actor, open.choices[0].id, firstAnswer(open.choices[0]), this.server.getStateID()).success, conceded: false };
    }
    if (open?.planned === 0 && open.actions[0]) return { acted: this.act(actor, open.actions[0]).success, conceded: false };
    const seat = this.config.seats[SEATS.indexOf(actor)] as Extract<SeatConfig, { kind: "bot" }>;
    const strategy = this.server.resolveAutomatedActionStrategyForPlayer(
      BOT_STRATEGY[seat.level],
      actor as PlayerId,
    );
    const result = this.server.takeAutomatedActionForCurrentActor({ strategy: strategy?.strategy });
    return { acted: true, conceded: result.fallbackTaken === "concede" };
  }

  #decision: { stateId: number; seat: Seat; decision: SeatDecision } | undefined;

  /** The legal actions for `seat`, or undefined when it is not that seat's decision. */
  decision(seat: Seat): SeatDecision | undefined {
    if (this.actor() !== seat) return undefined;
    const stateId = this.server.getStateID();
    if (this.#decision?.stateId === stateId && this.#decision.seat === seat) return this.#decision.decision;
    const { actorId, candidates } = this.server.enumerateAutomatedActionsForCurrentActor();
    if (actorId !== seat) return undefined;
    const canPassTurn = this.availableMoves(seat).some((move) => move.moveId === "passTurn");
    const board = this.board(seat);
    const choices = openChoices(board, seat as PlayerId);
    const options = openOptions(board, seat as PlayerId);
    const asked = new Set([...choices, ...options].map((question) => question.id));
    const actions = [...options.map((option) => option.action), ...personActions(candidates, asked)];
    const labels = new Map(options.flatMap(({ action, label }) => (label ? [[action, label] as const] : [])));
    const decision = { planned: candidates.length, actions, labels, choices, canPassTurn };
    this.#decision = { stateId, seat, decision };
    return decision;
  }

  /**
   * Plays the action at `index` of the list `decision(seat)` returned for state
   * `stateId`. An action chosen from an older state is refused, so a repeated
   * tap can never play whatever now sits at the same index.
   */
  actAt(seat: Seat, index: number, stateId: number) {
    if (stateId !== this.server.getStateID()) return { success: false as const, error: "The table changed before that action arrived" };
    const action = this.decision(seat)?.actions[index];
    if (!action) return { success: false as const, error: "That action is no longer available" };
    return this.act(seat, action);
  }

  /**
   * The seat's one mulligan: any cards from its hand, or none to keep it. Not
   * limited to the planner's suggestions; the engine checks the cards and the turn.
   */
  alterHand(seat: Seat, cardsToMulligan: string[], stateId: number) {
    if (stateId !== this.server.getStateID()) return { success: false as const, error: "The table changed before that action arrived" };
    return this.server.dispatch("alterHand", seat, { playerId: seat, cardsToMulligan });
  }

  /** Answers one of the questions `decision(seat)` listed; the engine re-validates it. */
  choose(seat: Seat, choiceId: string, answer: ChoiceAnswer, stateId: number) {
    if (stateId !== this.server.getStateID()) return { success: false as const, error: "The table changed before that action arrived" };
    const choice = this.decision(seat)?.choices.find((open) => open.id === choiceId);
    if (!choice) return { success: false as const, error: "That choice is no longer open" };
    const board = this.board(seat);
    const params = answerParams(board, seat as PlayerId, choice, answer);
    if (typeof params === "string") return { success: false as const, error: params };
    return board.bagEffects.some((effect) => effect.id === choiceId)
      ? this.server.dispatch("resolveBag", seat, { bagId: choiceId, params })
      : this.server.dispatch("resolveEffect", seat, { effectId: choiceId, params });
  }

  /** Plays one of the actions `decision(seat)` listed; the engine re-validates it. */
  act(seat: Seat, action: LorcanaAction) {
    const request = buildAutomatedActionMoveRequest(seat as PlayerId, action, SEATS as unknown as PlayerId[]);
    return this.server.dispatch(request.moveId, seat, (request.input as { args: Record<string, unknown> }).args);
  }

  passTurn(seat: Seat) {
    return this.server.dispatch("passTurn", seat, {});
  }

  concede(seat: Seat) {
    return this.server.concede(seat);
  }

  /** What `seat` may see: its own projected board, never the other hand or decks. */
  board(seat: Seat) {
    return this.clients[seat].getBoard();
  }

  availableMoves(seat: Seat) {
    return this.clients[seat].getAvailableMoves();
  }

  lore(seat: Seat): number {
    return this.server.getLore(seat);
  }

  turn(): number {
    return this.server.getTurnNumber();
  }
}

/** AI-vs-AI match, for the smoke test. */
export function playBotMatch({ seed, decks, actionLimit = 4000 }: { seed: string; decks: [string, string]; actionLimit?: number }) {
  const session = new LorcanaSession({
    seed,
    decks,
    seats: [{ kind: "bot", level: "normal" }, { kind: "bot", level: "hard" }],
  });
  let actions = 0;
  let stalled = 0;
  while (!session.winner() && actions < actionLimit) {
    const before = session.server.getStateID();
    const { acted, conceded } = session.stepBot();
    if (!acted || conceded) break;
    actions += 1;
    stalled = session.server.getStateID() === before ? stalled + 1 : 0;
    if (stalled > 50) break;
  }
  return {
    winner: session.winner(),
    actions,
    turns: session.turn(),
    lore: { player_one: session.lore("player_one"), player_two: session.lore("player_two") },
    deckChecks: session.deckChecks,
  };
}
