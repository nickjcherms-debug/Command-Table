// A local One Piece match for Command Table: the engine's pure state machine,
// two seats ("south" is the first person, "north" the second seat). People act
// by picking one of the legal commands the engine lists for them, or by
// answering the engine's prompt; the client never builds or validates a move.
// Bot seats act through the engine's own strategies.
import {
  applyCommand,
  commandFromDescriptor,
  createMatch,
  getLegalCommands,
  getSafeOnePieceAutomatedActionStrategyOption,
  resolveBotPromptCommand,
} from "../src/index.ts";
import type { EngineCommand, LegalCommandDescriptor, MatchSeat, MatchState, PromptState } from "../src/types.ts";
import { createRandomAPI } from "@tcg/engine-core";
import { deckConfig, type DeckSpec } from "./decks.ts";

export type Seat = MatchSeat;
export const SEATS: readonly Seat[] = ["south", "north"];

export type BotLevel = "easy" | "normal" | "hard";
export type SeatConfig = { kind: "human" } | { kind: "bot"; level: BotLevel };

export interface SessionConfig {
  seed: string;
  decks: [DeckSpec, DeckSpec];
  seats: [SeatConfig, SeatConfig];
  /** Who goes first. Defaults to the engine's rock-paper-scissors setup. */
  goingFirst?: Seat;
}

/** Engine strategy per bot level (see the engine's strategy registry). */
const BOT_STRATEGY: Record<BotLevel, string> = {
  easy: "greedy",
  normal: "heuristic",
  hard: "aggressive",
};

/** A person's answer to the engine's pending prompt. */
export interface PromptAnswer {
  optionId?: string;
  selectedIds?: string[];
}

/**
 * One choice a person can make: an engine command plus what to show. The
 * engine lists an attacker once with every legal target; a person picks the
 * target, so each target is its own move.
 */
export interface Move {
  type: LegalCommandDescriptor["type"];
  label: string;
  sourceId?: string;
  targetId?: string;
  command: EngineCommand;
}

/** A Character play the engine lists with no open slot: the area is full. */
function fullAreaPlay(descriptor: LegalCommandDescriptor): boolean {
  return descriptor.type === "playCard" && Boolean(descriptor.sourceId) && descriptor.slotChoices !== undefined && descriptor.slotChoices.length === 0;
}

export class OnePieceSession {
  state: MatchState;
  readonly config: SessionConfig;
  readonly #random: { random(): number };
  #commands: { stateId: number; seat: Seat; list: LegalCommandDescriptor[] } | undefined;
  #moves: { stateId: number; seat: Seat; list: Move[] } | undefined;
  #stateId = 0;

  constructor(config: SessionConfig) {
    this.config = config;
    this.state = createMatch({
      firstPlayer: config.goingFirst ?? "south",
      seed: config.seed,
      shuffleDecks: true,
      players: {
        south: deckConfig(config.decks[0], "south"),
        north: deckConfig(config.decks[1], "north"),
      },
    });
    this.#random = createRandomAPI(config.seed);
    this.#drainJudge();
  }

  stateId(): number {
    return this.#stateId;
  }

  isBot(seat: Seat): boolean {
    return this.config.seats[SEATS.indexOf(seat)]!.kind === "bot";
  }

  ended(): boolean {
    return this.state.status === "finished";
  }

  winner(): Seat | undefined {
    return this.state.winner ?? undefined;
  }

  /** The engine's first pending prompt, if any. */
  prompt(): PromptState | undefined {
    return this.state.promptQueue.find((prompt) => prompt.status === "pending");
  }

  /** The seat the engine is waiting on: the prompt's owner, a setup choice, or the active seat. */
  actor(): Seat | undefined {
    if (this.ended()) return undefined;
    const prompt = this.prompt();
    if (prompt && (prompt.seat === "south" || prompt.seat === "north")) return prompt.seat;
    if (this.state.status === "setup") {
      return SEATS.find((seat) => this.commands(seat).length > 0);
    }
    return this.commands(this.state.activeSeat).length > 0 ? this.state.activeSeat : undefined;
  }

  /** Every command `seat` may take now, in the engine's order, without conceding or prompt answers. */
  commands(seat: Seat): LegalCommandDescriptor[] {
    if (this.#commands?.stateId === this.#stateId && this.#commands.seat === seat) return this.#commands.list;
    const list = this.ended()
      ? []
      : getLegalCommands(this.state, seat).filter(
          (descriptor) =>
            descriptor.seat === seat &&
            descriptor.type !== "concede" &&
            descriptor.type !== "resolvePrompt" &&
            // Offer only moves that can be built into an engine command. A
            // Character play into a full area is built here (see moves()), so
            // it stays even though the bot helper below skips it.
            (fullAreaPlay(descriptor) || commandFromDescriptor(this.state, seat, descriptor, { random: () => 0 }) !== null),
        );
    this.#commands = { stateId: this.#stateId, seat, list };
    return list;
  }

  /** The person-facing choices for `seat` now, one per command (one per target for attacks). */
  moves(seat: Seat): Move[] {
    if (this.#moves?.stateId === this.#stateId && this.#moves.seat === seat) return this.#moves.list;
    const list: Move[] = [];
    for (const descriptor of this.commands(seat)) {
      const base = { type: descriptor.type, label: descriptor.label, ...(descriptor.sourceId ? { sourceId: descriptor.sourceId } : {}) };
      if (descriptor.type === "declareAttack" && descriptor.sourceId) {
        for (const targetId of descriptor.targetIds ?? []) {
          list.push({ ...base, targetId, command: { type: "declareAttack", seat, attackerId: descriptor.sourceId, targetId } });
        }
        continue;
      }
      if (descriptor.type === "chooseJoKenPo") {
        // The engine's helper picks for bots by round; a person picks the listed choice.
        const choice = descriptor.options?.[0]?.value;
        if (choice === "rock" || choice === "paper" || choice === "scissors") list.push({ ...base, command: { type: "chooseJoKenPo", seat, choice } });
        continue;
      }
      if (fullAreaPlay(descriptor)) {
        // With no slot, the engine asks which Character to trash first (3-7-6-1).
        list.push({ ...base, command: { type: "playCard", seat, instanceId: descriptor.sourceId! } });
        continue;
      }
      const command = commandFromDescriptor(this.state, seat, descriptor, { random: () => this.#random.random() });
      if (command) list.push({ ...base, command });
    }
    this.#moves = { stateId: this.#stateId, seat, list };
    return list;
  }

  /**
   * Plays the move at `index` of `moves(seat)` for state `stateId`. A
   * command chosen from an older state is refused, so a repeated tap can never
   * play whatever now sits at the same index.
   */
  actAt(seat: Seat, index: number, stateId: number): { success: boolean; error?: string } {
    if (stateId !== this.#stateId) return { success: false, error: "The table changed before that action arrived" };
    if (this.actor() !== seat || this.prompt()) return { success: false, error: "It isn't your decision" };
    const move = this.moves(seat)[index];
    if (!move) return { success: false, error: "That action is no longer available" };
    return this.#apply(move.command);
  }

  /** Answers the pending prompt owned by `seat`; the engine checks the selection. */
  answer(seat: Seat, stateId: number, answer: PromptAnswer): { success: boolean; error?: string } {
    if (stateId !== this.#stateId) return { success: false, error: "The table changed before that answer arrived" };
    const prompt = this.prompt();
    if (!prompt || prompt.seat !== seat) return { success: false, error: "There is no question for you right now" };
    return this.#apply({ type: "resolvePrompt", seat, promptId: prompt.id, ...answer } as EngineCommand);
  }

  concede(seat: Seat): { success: boolean; error?: string } {
    if (this.ended()) return { success: false, error: "The game is over" };
    return this.#apply({ type: "concede", seat } as EngineCommand);
  }

  /** One bot action for the current actor (a prompt answer or a command), if that actor is a bot. */
  stepBot(): { acted: boolean; error?: string } {
    const seat = this.actor();
    if (!seat || !this.isBot(seat)) return { acted: false };
    const level = (this.config.seats[SEATS.indexOf(seat)] as Extract<SeatConfig, { kind: "bot" }>).level;
    const option = getSafeOnePieceAutomatedActionStrategyOption(BOT_STRATEGY[level]);
    const context = { random: () => this.#random.random() };
    const prompt = this.prompt();
    let command: EngineCommand | null;
    if (prompt) {
      command = option.resolvePrompt?.(this.state, prompt, context) ?? resolveBotPromptCommand(this.state, prompt);
    } else {
      // The engine's bot helper cannot build a play into a full area; leave those out.
      const legal = this.commands(seat).filter((descriptor) => !fullAreaPlay(descriptor));
      command = option.strategy(this.state, seat, legal, context);
      if (!command) {
        const endTurn = legal.find((descriptor) => descriptor.type === "endTurn");
        const fallback = endTurn ?? legal[0];
        command = fallback ? commandFromDescriptor(this.state, seat, fallback, context) : null;
      }
    }
    if (!command) return { acted: false, error: "The AI could not find a move" };
    const result = this.#apply(command);
    return { acted: true, ...(result.success ? {} : { error: result.error }) };
  }

  #apply(command: EngineCommand): { success: boolean; error?: string } {
    const result = applyCommand(this.state, command);
    if (!result.accepted) return { success: false, error: result.reason ?? "The engine refused that action" };
    this.state = result.state;
    this.#stateId += 1;
    this.#drainJudge();
    return { success: true };
  }

  /** Judge prompts (rules arbitration the engine asks a judge about) resolve automatically. */
  #drainJudge(): void {
    for (let safety = 0; safety < 50; safety++) {
      const prompt = this.prompt();
      if (!prompt || prompt.seat !== "judge") return;
      const command = resolveBotPromptCommand(this.state, prompt);
      if (!command) return;
      const result = applyCommand(this.state, command);
      if (!result.accepted) return;
      this.state = result.state;
      this.#stateId += 1;
    }
  }
}

/** AI-vs-AI match through the session, for the smoke test. */
export function playSessionBotMatch({ seed, decks, actionLimit = 3000 }: { seed: string; decks: [DeckSpec, DeckSpec]; actionLimit?: number }) {
  const session = new OnePieceSession({ seed, decks, seats: [{ kind: "bot", level: "normal" }, { kind: "bot", level: "normal" }] });
  let actions = 0;
  let error: string | undefined;
  while (!session.ended() && actions < actionLimit) {
    const step = session.stepBot();
    if (step.error) error = step.error;
    if (!step.acted) break;
    actions += 1;
  }
  return { winner: session.winner() ?? null, termination: session.state.finishReason ?? (session.ended() ? "finished" : "stopped"), actions, ...(error ? { error } : {}) };
}
