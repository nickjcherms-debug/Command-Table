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
    const seat = this.config.seats[SEATS.indexOf(actor)] as Extract<SeatConfig, { kind: "bot" }>;
    const strategy = this.server.resolveAutomatedActionStrategyForPlayer(
      BOT_STRATEGY[seat.level],
      actor as PlayerId,
    );
    const result = this.server.takeAutomatedActionForCurrentActor({ strategy: strategy?.strategy });
    return { acted: true, conceded: result.fallbackTaken === "concede" };
  }

  /** A person's move, validated by the engine for that seat. */
  submit(seat: Seat, moveType: string, payload: Record<string, unknown>) {
    return this.server.dispatch(moveType, seat, payload);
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
