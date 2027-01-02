// A local Flesh and Blood match for Command Table: one engine runtime, two
// seats. People act by picking one of the legal commands the engine lists for
// them (labels, targets and payments already filled in), so the client never
// builds or validates a move. Bot seats act through the engine's own
// strategies. Each seat sees only the engine's viewer projection for that seat,
// so hands, arsenals and decks stay hidden.
import { decodeFabCommand } from "../src/moves.ts";
import type { createFabPracticeMatch } from "../src/automation/create-practice-match.ts";
import { FabTestEngine } from "../src/testing/test-engine.ts";
import { resolveSeatDeck } from "./decks.ts";
import { PRACTICE_PLAYER_1, PRACTICE_PLAYER_2 } from "../src/automation/sample-decks.ts";
import {
  chooseAutomatedAction,
  concedeCommand,
  seatMustAct,
  submitAutomatedAction,
} from "../src/automation/bot-strategies.ts";
import { getSafeFabAutomatedActionStrategyOption } from "../src/automation/strategy-registry.ts";
import { getFabAutoPassPriorityCommand } from "../src/automation/auto-pass.ts";
import {
  botEligibleFabCommands,
  listLegalCommands,
  type FabLegalCommand,
} from "../src/automation/legal-commands.ts";
import type { FabPlayerLog } from "../src/player-log.ts";
import { nextRandom, seedFromString } from "../src/random.ts";

export type Seat = "player_one" | "player_two";
export const SEATS: readonly Seat[] = ["player_one", "player_two"];

export type BotLevel = "easy" | "normal" | "hard";
export type SeatConfig = { kind: "human" } | { kind: "bot"; level: BotLevel };

export interface SessionConfig {
  seed: string;
  /** Each a prebuilt deck id (PREBUILT_DECKS) or a pasted decklist (see decks.ts). */
  decks: [string, string];
  seats: [SeatConfig, SeatConfig];
  /** Who starts. Defaults to a seeded pick. */
  goingFirst?: Seat;
}

/** Engine strategy per bot level (see the engine's strategy registry). */
const BOT_STRATEGY: Record<BotLevel, string> = {
  easy: "value-extract",
  normal: "heuristic",
  hard: "hero-profile",
};

const PLAYER_IDS: Record<Seat, string> = { player_one: PRACTICE_PLAYER_1, player_two: PRACTICE_PLAYER_2 };

// FNV-1a: a stable seeded coin flip for who starts.
function seededSeat(seed: string): Seat {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  return (h >>> 0) % 2 === 0 ? "player_one" : "player_two";
}

type Runtime = ReturnType<typeof createFabPracticeMatch>["runtime"];

export class FabSession {
  readonly runtime: Runtime;
  readonly config: SessionConfig;
  /** The engine's narrative of every accepted command, both players' private details included: show it only through `seatView`. */
  readonly playerLogs: FabPlayerLog[] = [];
  #rng: ReturnType<typeof seedFromString>;
  #commands: { stateId: number; seat: Seat; list: FabLegalCommand[] } | undefined;

  constructor(config: SessionConfig) {
    this.config = config;
    // Bots and people both use the engine's "auto-pass" mode: it passes
    // priority only when passing is the seat's sole legal action, and never
    // closes a window the rules reserve for a decision (defending, the end of
    // the action phase). People still see every real choice.
    const automation = {
      priorityMode: "auto-pass" as const,
      autoOrderTriggers: true,
      autoSelectSingletonTargets: true,
    };
    // As the engine's createFabPracticeMatch seats two decks, but a seat's deck
    // may also be a pasted list.
    const player1 = resolveSeatDeck(config.decks[0], config.seed);
    const player2 = resolveSeatDeck(config.decks[1], `${config.seed}:p2`);
    const engine = FabTestEngine.create({
      seed: config.seed,
      player1Id: PRACTICE_PLAYER_1,
      player2Id: PRACTICE_PLAYER_2,
      firstPlayerId: PLAYER_IDS[config.goingFirst ?? seededSeat(config.seed)],
      player1: player1.player,
      player2: player2.player,
      cardDefinitions: { ...player1.cardDefinitions, ...player2.cardDefinitions },
      automation: {
        automationPreferences: { [PRACTICE_PLAYER_1]: automation, [PRACTICE_PLAYER_2]: automation },
      },
    });
    this.runtime = engine.getRuntime();
    this.#rng = seedFromString(config.seed);
    this.#drain();
  }

  playerId(seat: Seat): string {
    return PLAYER_IDS[seat];
  }

  seatOf(playerId: string | null | undefined): Seat | undefined {
    if (playerId === PRACTICE_PLAYER_1) return "player_one";
    if (playerId === PRACTICE_PLAYER_2) return "player_two";
    return undefined;
  }

  isBot(seat: Seat): boolean {
    return this.config.seats[SEATS.indexOf(seat)]!.kind === "bot";
  }

  stateId(): number {
    return this.runtime.getStateID();
  }

  winner(): Seat | undefined {
    if (!this.runtime.hasGameEnded()) return undefined;
    return this.seatOf(this.runtime.getGameEndResult()?.winnerId ?? null);
  }

  ended(): boolean {
    return this.runtime.hasGameEnded();
  }

  /** The seat the engine is waiting on: a decision, a defense, or priority. */
  actor(): Seat | undefined {
    if (this.runtime.hasGameEnded()) return undefined;
    const state = this.runtime.getState();
    const ordered = [
      state.decision?.actorId,
      this.runtime.getPriorityPlayerId(),
      this.runtime.getActivePlayerId(),
      PRACTICE_PLAYER_1,
      PRACTICE_PLAYER_2,
    ];
    const seen = new Set<string>();
    for (const id of ordered) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const seat = this.seatOf(id);
      if (seat && this.commands(seat).length > 0) return seat;
    }
    return undefined;
  }

  /**
   * Every action `seat` may take now, in the engine's order and with its labels.
   * Player-only settings commands (yields, automation toggles) are left out.
   */
  commands(seat: Seat): FabLegalCommand[] {
    const stateId = this.runtime.getStateID();
    if (this.#commands?.stateId === stateId && this.#commands.seat === seat) return this.#commands.list;
    const list = this.runtime.hasGameEnded()
      ? []
      : botEligibleFabCommands(listLegalCommands(this.runtime, this.playerId(seat))).filter(
          (command) => command.move !== "concede",
        );
    this.#commands = { stateId, seat, list };
    return list;
  }

  /**
   * Plays the command at `index` of the list `commands(seat)` returned for state
   * `stateId`. A command chosen from an older state is refused, so a repeated
   * tap can never play whatever now sits at the same index.
   */
  actAt(seat: Seat, index: number, stateId: number): { success: boolean; error?: string } {
    if (stateId !== this.runtime.getStateID()) return { success: false, error: "The table changed before that action arrived" };
    if (this.actor() !== seat) return { success: false, error: "It isn't your decision" };
    const command = this.commands(seat)[index];
    if (!command) return { success: false, error: "That action is no longer available" };
    const result = this.#apply(seat, command);
    this.#drain();
    return result;
  }

  concede(seat: Seat): { success: boolean; error?: string } {
    if (this.runtime.hasGameEnded()) return { success: false, error: "The game is over" };
    return this.#apply(seat, concedeCommand(this.runtime, this.playerId(seat)));
  }

  /** One bot action for the current actor, if that actor is a bot. */
  stepBot(): { acted: boolean; conceded: boolean; error?: string } {
    const seat = this.actor();
    if (!seat || !this.isBot(seat)) {
      // Nobody listed can act; a seat the rules still require answers by conceding.
      if (!seat && !this.runtime.hasGameEnded()) return this.#stuck();
      return { acted: false, conceded: false };
    }
    const actorId = this.playerId(seat);
    const level = (this.config.seats[SEATS.indexOf(seat)] as Extract<SeatConfig, { kind: "bot" }>).level;
    const strategy = getSafeFabAutomatedActionStrategyOption(BOT_STRATEGY[level]).strategy;
    const roll = nextRandom(this.#rng);
    this.#rng = roll.state;
    const legal = this.commands(seat);
    const chosen =
      chooseAutomatedAction(this.runtime, actorId, strategy, { random: () => roll.value }) ??
      legal[0] ??
      concedeCommand(this.runtime, actorId);
    const submitted = submitAutomatedAction(this.runtime, actorId, chosen, legal);
    if (submitted.playerLog) this.playerLogs.push(submitted.playerLog);
    this.#drain();
    return {
      acted: true,
      conceded: submitted.conceded === true,
      ...(submitted.advanced || submitted.conceded ? {} : { error: submitted.error ?? "The AI could not apply a move" }),
    };
  }

  #stuck(): { acted: boolean; conceded: boolean; error?: string } {
    for (const seat of SEATS) {
      const id = this.playerId(seat);
      if (seatMustAct(this.runtime, id) && this.isBot(seat)) {
        this.#apply(seat, concedeCommand(this.runtime, id));
        return { acted: true, conceded: true };
      }
    }
    return { acted: false, conceded: false, error: "No player has a legal action" };
  }

  #apply(seat: Seat, command: FabLegalCommand): { success: boolean; error?: string } {
    const decoded = decodeFabCommand(command.move, command.payload);
    if (!decoded) return { success: false, error: `The engine could not read "${command.label}"` };
    const result = this.runtime.applyCommand(this.playerId(seat), decoded);
    if (!result.success) return { success: false, error: result.error ?? "The engine refused that action" };
    this.playerLogs.push(result.playerLog);
    return { success: true };
  }

  /** Closes priority windows automation may close (pass is the only legal action). */
  #drain(): void {
    for (let safety = 0; safety < 128; safety += 1) {
      if (this.runtime.hasGameEnded()) return;
      const command = getFabAutoPassPriorityCommand(this.runtime, { kind: "pass-only" });
      if (!command) return;
      const holder = this.seatOf(this.runtime.getPriorityPlayerId());
      if (!holder) return;
      const before = this.runtime.getStateID();
      if (!this.#apply(holder, command).success || this.runtime.getStateID() === before) return;
    }
  }
}

/** AI-vs-AI match through the session, for the smoke test. */
export function playSessionBotMatch({
  seed,
  decks,
  actionLimit = 3000,
}: {
  seed: string;
  decks: [string, string];
  actionLimit?: number;
}) {
  const session = new FabSession({
    seed,
    decks,
    seats: [{ kind: "bot", level: "normal" }, { kind: "bot", level: "normal" }],
  });
  let actions = 0;
  let stalled = 0;
  let error: string | undefined;
  while (!session.ended() && actions < actionLimit) {
    const before = session.stateId();
    const step = session.stepBot();
    if (step.error) error = step.error;
    if (!step.acted || step.conceded) break;
    actions += 1;
    stalled = session.stateId() === before ? stalled + 1 : 0;
    if (stalled > 50) break;
  }
  return { winner: session.winner(), ended: session.ended(), actions, error };
}
