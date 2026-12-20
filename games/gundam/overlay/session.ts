// A local Gundam match for Command Table: one engine runtime, two seats.
// People act by picking one of the legal actions the engine enumerates for
// them (targets and payments already filled in), so the client never builds or
// validates a move. Bot seats act through the engine's own planner. Each seat
// sees only the engine's board projection for that seat, so hands stay hidden.
import {
  candidateToCommand,
  enumerateGundamBotCandidates,
  takeAutomatedActionWithFallback,
  type GundamBotCandidate,
  type PlayerId,
} from "@tcg/gundam-engine";

import { buildBenchRuntime, PLAYER_ONE, PLAYER_TWO, type BenchDeckId } from "../src/runtime.ts";
import { resolveDeck } from "./decks.ts";
import { REGISTERED_STRATEGIES, type BenchStrategyId } from "../src/strategies.ts";

export type Seat = "player_one" | "player_two";
export const SEATS: readonly Seat[] = ["player_one", "player_two"];

export type BotLevel = "easy" | "normal" | "hard";
export type SeatConfig = { kind: "human" } | { kind: "bot"; level: BotLevel };

export interface SessionConfig {
  seed: string;
  /** Each a prebuilt deck id or a pasted decklist (see decks.ts). */
  decks: [string, string];
  seats: [SeatConfig, SeatConfig];
}

/** Upstream bench strategy per bot level. */
const BOT_STRATEGY: Record<BotLevel, BenchStrategyId> = {
  easy: "greedy-legal",
  normal: "combat-aware",
  hard: "iter-production",
};

const PLAYER_IDS: Record<Seat, PlayerId> = { player_one: PLAYER_ONE, player_two: PLAYER_TWO };

export class GundamSession {
  readonly config: SessionConfig;
  readonly runtime: ReturnType<typeof buildBenchRuntime>["runtime"];
  readonly staticResources: ReturnType<typeof buildBenchRuntime>["staticResources"];
  #candidates: { stateId: number; seat: Seat; list: readonly GundamBotCandidate[] } | undefined;

  constructor(config: SessionConfig) {
    this.config = config;
    const built = buildBenchRuntime({
      p1Deck: resolveDeck(config.decks[0]),
      p2Deck: resolveDeck(config.decks[1]),
      seed: config.seed,
    });
    this.runtime = built.runtime;
    this.staticResources = built.staticResources;
  }

  playerId(seat: Seat): PlayerId {
    return PLAYER_IDS[seat];
  }

  seatOf(playerId: string | null | undefined): Seat | undefined {
    if (playerId === PLAYER_ONE) return "player_one";
    if (playerId === PLAYER_TWO) return "player_two";
    return undefined;
  }

  isBot(seat: Seat): boolean {
    return this.config.seats[SEATS.indexOf(seat)]!.kind === "bot";
  }

  stateId(): number {
    return this.runtime.getState().ctx._stateID;
  }

  ended(): boolean {
    return this.runtime.getState().ctx.status.gameEnded === true;
  }

  winner(): Seat | undefined {
    return this.ended() ? this.seatOf(this.runtime.getState().ctx.status.winner as string | undefined) : undefined;
  }

  /** The seat the engine is waiting on (setup choices, priority, blocks, effects). */
  actor(): Seat | undefined {
    if (this.ended()) return undefined;
    return this.seatOf(this.runtime.getState().ctx.status.activePlayer as string);
  }

  /**
   * Every action `seat` may take now, as the engine enumerates them.
   * shortcut: the enumerator caps very large target combinations (its
   * DEFAULT_GUNDAM_CANDIDATE_SEARCH_CAPS), so a rare multi-target effect may
   * offer fewer combinations than the rules allow; raise the caps here if a
   * card report shows a missing choice.
   */
  candidates(seat: Seat): readonly GundamBotCandidate[] {
    const stateId = this.stateId();
    if (this.#candidates?.stateId === stateId && this.#candidates.seat === seat) return this.#candidates.list;
    const list = this.ended()
      ? []
      : enumerateGundamBotCandidates(this.runtime.getState(), this.playerId(seat), this.staticResources).filter(
          (candidate) => candidate.family !== "concede" && candidate.family !== "dropOpponent" && candidate.family !== "skipOpponentTurn",
        );
    this.#candidates = { stateId, seat, list };
    return list;
  }

  /**
   * Plays the action at `index` of `candidates(seat)` for state `stateId`. An
   * action chosen from an older state is refused, so a repeated tap can never
   * play whatever now sits at the same index.
   */
  actAt(seat: Seat, index: number, stateId: number): { success: boolean; error?: string } {
    if (stateId !== this.stateId()) return { success: false, error: "The table changed before that action arrived" };
    if (this.actor() !== seat) return { success: false, error: "It isn't your decision" };
    const candidate = this.candidates(seat)[index];
    if (!candidate) return { success: false, error: "That action is no longer available" };
    return this.#submit(seat, candidate);
  }

  concede(seat: Seat): { success: boolean; error?: string } {
    if (this.ended()) return { success: false, error: "The game is over" };
    return this.#submit(seat, { family: "concede" });
  }

  /** One bot action for the current actor, if that actor is a bot. */
  stepBot(): { acted: boolean; error?: string } {
    const seat = this.actor();
    if (!seat || !this.isBot(seat)) return { acted: false };
    const level = (this.config.seats[SEATS.indexOf(seat)] as Extract<SeatConfig, { kind: "bot" }>).level;
    const before = this.stateId();
    const result = takeAutomatedActionWithFallback(this.runtime, this.playerId(seat), REGISTERED_STRATEGIES[BOT_STRATEGY[level]], this.staticResources);
    if (this.stateId() === before && !this.ended()) return { acted: false, error: `The AI could not act (${result.outcome})` };
    return { acted: true };
  }

  #submit(seat: Seat, candidate: GundamBotCandidate): { success: boolean; error?: string } {
    const { move, args } = candidateToCommand(candidate);
    const stateID = this.stateId();
    const result = this.runtime.executeCommand(
      { commandID: `ct-${seat}-${stateID}-${move}`, move, prevStateID: stateID, actorRole: "player", args },
      this.playerId(seat),
    );
    return result.success ? { success: true } : { success: false, error: (result as { error?: string }).error ?? "The engine refused that action" };
  }
}

/** AI-vs-AI match through the session, for the smoke test. */
export function playSessionBotMatch({ seed, decks, actionLimit = 3000 }: { seed: string; decks: [BenchDeckId, BenchDeckId]; actionLimit?: number }) {
  const session = new GundamSession({ seed, decks, seats: [{ kind: "bot", level: "normal" }, { kind: "bot", level: "normal" }] });
  let actions = 0;
  let error: string | undefined;
  while (!session.ended() && actions < actionLimit) {
    const step = session.stepBot();
    if (step.error) error = step.error;
    if (!step.acted) break;
    actions += 1;
  }
  return { winner: session.winner(), ended: session.ended(), actions, error };
}
