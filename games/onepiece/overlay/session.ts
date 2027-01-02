// A One Piece match for Command Table: one engine state, two seats. People act
// by picking one of the legal commands the engine lists, or by answering the
// choice it asks for; the engine re-checks both. Each seat sees only the
// engine's projection for that seat (view.ts), so hands and Life stay hidden.
import { createRandomAPI } from "@tcg/engine-core";

import { heuristicAgent } from "../src/automation/heuristic-strategy.ts";
import { greedyStrategy, toBotAgent, valueRankedStrategy, type OnePieceBotAgent } from "../src/automation/bot-strategies.ts";
import { resolveBotPromptCommand } from "../src/automation/bot-harness.ts";
import { applyCommand, createMatch, getLegalCommands } from "../src/core.ts";
import type { CardZone, EngineAnimation, EngineCommand, LegalCommandDescriptor, MatchSeat, MatchState, PromptResolution, PromptState } from "../src/types.ts";
import { resolveDeck } from "./decks.ts";
import { hideFrom } from "./fairness.ts";

export type Seat = "player_one" | "player_two";
export const SEATS: readonly Seat[] = ["player_one", "player_two"];
const ENGINE_SEAT: Record<Seat, MatchSeat> = { player_one: "south", player_two: "north" };
export const seatOf = (seat: MatchSeat): Seat => (seat === "south" ? "player_one" : "player_two");

export type BotLevel = "easy" | "normal" | "hard";
export type SeatConfig = { kind: "human" } | { kind: "bot"; level: BotLevel };

export interface SessionConfig {
  seed: string;
  /** Each a ready-made deck id or a pasted decklist (see decks.ts). */
  decks: [string, string];
  seats: [SeatConfig, SeatConfig];
  names?: [string, string];
}

/** One thing a seat may do now: an engine command, its targets filled in. */
export interface Action {
  command: EngineCommand;
  label: string;
  sourceId?: string;
  targetId?: string;
}

/**
 * Something that just happened, for the table's sounds and effects. Ids only
 * grow; cues of one moment may share an id.
 */
export interface Cue {
  id: number;
  kind: "play" | "resource" | "ability" | "attack" | "block" | "damage" | "heal" | "score" | "destroy" | "draw" | "discard" | "token" | "counter";
  /** The player it happened to. */
  seat?: Seat;
  /** The card it happened to, by instance id. */
  cardId?: string;
  /** Damage dealt, points gained, cards drawn. */
  amount?: number;
}

const CUE_LIMIT = 30;

/** A card's move between zones, as the cue both players get: where it went and whose it is, never a hidden card's id. */
function moveCue(from: CardZone, to: CardZone, cardId: string, seat: Seat): Omit<Cue, "id"> | undefined {
  if (from === "deck" && to === "hand") return { kind: "draw", seat, amount: 1 };
  if (from === "life") return { kind: "damage", seat, amount: 1 };
  if (to === "character" || to === "stage") return { kind: "play", seat, cardId };
  if (from === "character" && to === "trash") return { kind: "destroy", seat, cardId };
  if (from === "hand" && (to === "resolution" || to === "trash")) return { kind: "play", seat };
  return undefined;
}

export type ActResult = { success: true } | { success: false; error: string };
const refuse = (error: string): ActResult => ({ success: false, error });

const BOTS: Record<BotLevel, OnePieceBotAgent> = {
  easy: toBotAgent(greedyStrategy),
  normal: toBotAgent(valueRankedStrategy),
  hard: heuristicAgent,
};

/** The engine lists attacks, setup choices and full-board plays once each; people pick a finished command. */
function expand(legal: LegalCommandDescriptor): Action[] {
  const { type, label, sourceId } = legal;
  const seat = legal.seat as MatchSeat;
  const base = { label, ...(sourceId ? { sourceId } : {}) };
  switch (type) {
    case "chooseJoKenPo":
      return [{ ...base, command: { type, seat, choice: legal.options![0]!.id as "rock" | "paper" | "scissors" } }];
    case "chooseFirstPlayer":
      return legal.targetIds!.map((id) => ({ ...base, targetId: id, command: { type, seat, firstPlayer: id as MatchSeat } }));
    case "mulligan":
    case "keepHand":
    case "startGame":
    case "endTurn":
      return [{ ...base, command: { type, seat } }];
    case "playCard":
      return [{ ...base, command: { type, seat, instanceId: sourceId! } }];
    case "attachDon":
      return [{ ...base, command: { type, seat, targetId: sourceId!, amount: 1 } }];
    case "declareAttack":
      return legal.targetIds!.map((targetId) => ({ ...base, targetId, command: { type, seat, attackerId: sourceId!, targetId } }));
    case "activateEffect":
      return [{ ...base, command: { type, seat, sourceInstanceId: sourceId!, trigger: "activateMain" } }];
    // Conceding has its own button, and choices are answered through `answer`.
    default:
      return [];
  }
}

export class OnePieceSession {
  readonly config: SessionConfig;
  state: MatchState;
  /** Counts accepted commands, so an action picked from an older table is refused. */
  stateId = 0;
  /** What happened lately, for sounds and effects. */
  cues: Cue[] = [];
  #cueId = 0;
  readonly #random: () => number;
  /** Abilities the bots already used, by turn and card. */
  readonly #botUsed = new Set<string>();

  constructor(config: SessionConfig) {
    this.config = config;
    const random = createRandomAPI(`${config.seed}:bots`);
    this.#random = () => random.random();
    const player = (i: 0 | 1) => ({ ...resolveDeck(config.decks[i]), playerName: config.names?.[i] ?? `Player ${i + 1}` });
    this.state = createMatch({ firstPlayer: "south", seed: config.seed, shuffleDecks: true, players: { south: player(0), north: player(1) } });
  }

  ended(): boolean {
    return this.state.status === "finished";
  }

  winner(): Seat | undefined {
    return this.state.winner ? seatOf(this.state.winner) : undefined;
  }

  isBot(seat: Seat): boolean {
    return this.config.seats[SEATS.indexOf(seat)]!.kind === "bot";
  }

  #prompt(): PromptState | undefined {
    return this.state.promptQueue.find((prompt) => prompt.status === "pending");
  }

  /** The choice the engine is waiting on from `seat`, if any. */
  prompt(seat: Seat): PromptState | undefined {
    const prompt = this.#prompt();
    return prompt?.seat === ENGINE_SEAT[seat] ? prompt : undefined;
  }

  /** The seat the engine is waiting on: a pending choice, then setup, then the turn. */
  actor(): Seat | undefined {
    if (this.ended()) return undefined;
    const prompt = this.#prompt();
    if (prompt) return prompt.seat === "judge" ? undefined : seatOf(prompt.seat);
    if (this.state.status === "setup") return SEATS.find((seat) => this.actions(seat).length > 0);
    return seatOf(this.state.activeSeat);
  }

  /** Every command `seat` may give now. Empty while a choice is pending. */
  actions(seat: Seat): Action[] {
    if (this.ended() || this.#prompt()) return [];
    return getLegalCommands(this.state, ENGINE_SEAT[seat]).flatMap(expand);
  }

  actAt(seat: Seat, index: number, stateId: number): ActResult {
    if (stateId !== this.stateId) return refuse("The table changed before that action arrived");
    const action = this.actions(seat)[index];
    return action ? this.#apply(action.command) : refuse("That action is no longer available");
  }

  /** Answers the pending choice; the engine checks the option, the cards and how many. */
  answer(seat: Seat, resolution: Omit<PromptResolution, "promptId">, stateId: number): ActResult {
    if (stateId !== this.stateId) return refuse("The table changed before that action arrived");
    const prompt = this.prompt(seat);
    if (!prompt) return refuse("It isn't your decision");
    const ids = resolution.selectedIds ?? [];
    if (new Set(ids).size !== ids.length) return refuse("Each card can be picked only once");
    return this.#apply({ type: "resolvePrompt", seat: ENGINE_SEAT[seat], promptId: prompt.id, ...resolution });
  }

  concede(seat: Seat): ActResult {
    return this.ended() ? refuse("The game is over") : this.#apply({ type: "concede", seat: ENGINE_SEAT[seat] });
  }

  /**
   * What a bot may choose from. It uses each ability once a turn: some cost
   * nothing and have no limit (OP10-030 Smoker), and the bots would never stop.
   * shortcut: a repeat worth paying for is lost too; drop this when upstream's bots weigh repeats.
   */
  #botCommands(seat: MatchSeat): LegalCommandDescriptor[] {
    return getLegalCommands(this.state, seat).filter(
      (legal) => legal.type !== "concede" && !(legal.type === "activateEffect" && this.#botUsed.has(`${this.state.turnNumber}:${legal.sourceId}`)),
    );
  }

  /** One bot command, if the seat the engine waits on is a bot. */
  stepBot(): { acted: boolean; error?: string } {
    const seat = this.actor();
    if (!seat || !this.isBot(seat)) return { acted: false };
    const bot = BOTS[(this.config.seats[SEATS.indexOf(seat)] as Extract<SeatConfig, { kind: "bot" }>).level];
    const engineSeat = ENGINE_SEAT[seat];
    const known = hideFrom(this.state, engineSeat, this.#random);
    const context = { random: this.#random };
    const prompt = this.prompt(seat);
    const commands = prompt
      ? [bot.resolvePrompt?.(known, prompt, context), resolveBotPromptCommand(known, prompt)]
      : [bot.choose(known, engineSeat, this.#botCommands(engineSeat), context), { type: "endTurn", seat: engineSeat } as const];
    let error = "no command";
    for (const command of commands) {
      if (!command) continue;
      const used = command.type === "activateEffect" ? `${this.state.turnNumber}:${command.sourceInstanceId}` : undefined;
      const result = this.#apply(command);
      if (used) this.#botUsed.add(used);
      if (result.success) return { acted: true };
      error = result.error;
    }
    return { acted: false, error: `The AI could not act (${error})` };
  }

  #apply(command: EngineCommand): ActResult {
    const result = applyCommand(this.state, command);
    if (!result.accepted) return refuse(result.reason ?? "The engine refused that action");
    this.state = result.state;
    this.#cue(result.animations);
    this.stateId += 1;
    this.#settleJudge();
    return { success: true };
  }

  /** Nobody sits in the judge's seat: an effect the engine can't play is skipped, and view.ts names its card. */
  #settleJudge() {
    for (let prompt = this.#prompt(); prompt?.seat === "judge"; prompt = this.#prompt()) {
      const result = applyCommand(this.state, resolveBotPromptCommand(this.state, prompt)!);
      if (!result.accepted) throw new Error(`One Piece engine: a judge choice could not be settled (${result.reason})`);
      this.state = result.state;
      this.#cue(result.animations);
    }
  }

  /** Keeps what the engine reports for its own animations. */
  #cue(animations: readonly EngineAnimation[]) {
    const seatOfCard = (id: string) => (this.state.cards[id] ? seatOf(this.state.cards[id]!.controller) : undefined);
    for (const { data } of animations) {
      const cue =
        data.kind === "cardMove" ? moveCue(data.fromZone, data.toZone, data.cardId, seatOf(data.fromOwner))
        : data.kind === "attack" ? ({ kind: "attack", seat: seatOfCard(data.attackerId), cardId: data.attackerId } as const)
        : data.kind === "effect" ? ({ kind: "ability", seat: seatOfCard(data.sourceInstanceId) } as const)
        : data.name === "donAttached" ? ({ kind: "resource", cardId: String(data.params.targetId) } as const)
        : undefined;
      if (cue) this.cues.push({ id: this.#cueId++, ...cue });
    }
    this.cues = this.cues.slice(-CUE_LIMIT);
  }
}
