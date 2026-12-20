// A playable Digimon match for Command Table: one engine, two seats, each
// either a person or an Aegis bot. Mirrors what Aegis's game room does for a
// local match, without Colyseus networking:
// - people act through submit(seat, intent), the same intents the room accepts;
// - each seat reads its own projected view, encoded and decoded with the same
//   Colyseus schema views the room sends, so hidden zones stay hidden;
// - bots are Aegis's BotPlayer, paced in real time like a room bot.
import { GameState, type DecisionRequest, type Intent, type IntentResult, type Seat, type ServerEvent } from "@aegis/shared";
import { BotDifficulty } from "@aegis/shared/bot/BotDifficulty";
import { BotStyle } from "@aegis/shared/bot/BotStyle";
import { Decoder, Encoder } from "@colyseus/schema";
import { GameEngine } from "#api/engine/GameEngine";
import type { Decklist } from "#api/engine/testDecks";
import { BotPlayer } from "#api/bot/BotPlayer";
import { createLevelBotOptions } from "#api/bot/levels/createLevelBotOptions";
import { mainActionReady } from "#api/bot/training/actions";
import { addDigivolutionSources } from "./digivolutionSources.js";

export type BotDifficultyLevel = "beginner" | "casual" | "standard" | "expert" | "master";
export type BotStyleName = "aggressive" | "balanced" | "defensive";

export type SeatController =
  | { kind: "human"; name: string; deck: Decklist }
  | { kind: "bot"; name: string; deck: Decklist; difficulty?: BotDifficultyLevel; style?: BotStyleName };

export interface SessionOptions {
  seed: number;
  seats: readonly [SeatController, SeatController];
  /** Who goes first; random from the seed when omitted. */
  firstSeat?: Seat;
  /** "realtime" (default) paces bots like a room bot; "instant" is for tests and simulations. */
  botPace?: "realtime" | "instant";
}

/** What a seat sees, as plain JSON: Aegis's GameState after that seat's view filter. */
export type SeatView = Record<string, unknown>;

export interface SessionUpdate {
  /** Engine events since the last update, in order (for the log and animations). */
  events: ServerEvent[];
  /** Rejected intents since the last update. */
  rejections: { seat: Seat; intent: Intent["type"]; reason: string }[];
}

export interface DigimonSession {
  view(seat: Seat): SeatView;
  /** The seat the engine is waiting on, or undefined while it is resolving. */
  inputSeat(): Seat | undefined;
  /** The open decision for this seat, if the engine is waiting on one. */
  decision(seat: Seat): DecisionRequest | undefined;
  submit(seat: Seat, intent: Intent): IntentResult;
  subscribe(listener: (update: SessionUpdate) => void): () => void;
  dispose(): void;
}

const SEATS = [0, 1] as const;

/** Fraction of Aegis's room think time a local bot waits before each action. */
const BOT_PACE_SCALE = 0.4;

export function createSession(options: SessionOptions): DigimonSession {
  const state = new GameState();
  const bots: (BotPlayer | undefined)[] = [undefined, undefined];
  const decisions: (DecisionRequest | undefined)[] = [undefined, undefined];
  const listeners = new Set<(update: SessionUpdate) => void>();
  let pending: SessionUpdate = { events: [], rejections: [] };
  let flushQueued = false;
  let disposed = false;

  let version = 0;
  // Who may act and what the engine is busy with, as of the last update sent.
  let publishedInput = "";
  const inputKey = () =>
    `${engine.inputSeat ?? "-"}:${busyReasons(engine).join(",")}:${state.turnCount}:${state.phase}:${state.memory}:${state.stateVersion}`;
  const notify = () => {
    version += 1;
    if (flushQueued || disposed) return;
    flushQueued = true;
    queueMicrotask(() => {
      flushQueued = false;
      if (disposed) return;
      const update = pending;
      pending = { events: [], rejections: [] };
      publishedInput = inputKey();
      for (const listener of listeners) listener(update);
    });
  };

  const engine = new GameEngine(state, {
    seed: options.seed,
    ...(options.firstSeat === undefined ? {} : { firstSeat: options.firstSeat }),
    requestDecision: (seat, request) => {
      decisions[seat] = request;
      bots[seat]?.onDecisionRequested(request);
      notify();
    },
    onActionSettled: (seat, intentType) => {
      bots[seat]?.onActionSettled(intentType);
      notify();
    },
    // The engine emits from inside its own steps, so nothing here may throw: an
    // exception would abort the step half-done (a window mirrored but never opened).
    emit: (event: ServerEvent) => {
      if (disposed) return;
      try {
        pending.events.push(copyEvent(event));
        bots[0]?.onEvent(event);
        bots[1]?.onEvent(event);
      } catch (error) {
        console.error("[digimon] event listener failed", event.kind, error);
      }
      notify();
    },
  });

  const apply = (seat: Seat, intent: Intent): IntentResult => {
    if (disposed) return { ok: false, reason: "internal-error" };
    let result: IntentResult;
    try {
      result = engine.applyIntent(seat, intent);
    } catch (error) {
      console.error("[digimon] intent failed", intent.type, error);
      result = { ok: false, reason: "internal-error" };
    }
    if (!result.ok) pending.rejections.push({ seat, intent: intent.type, reason: result.reason });
    notify();
    return result;
  };

  for (const seat of SEATS) {
    const controller = options.seats[seat];
    if (controller.kind !== "bot") continue;
    const botSeed = options.seed + (seat + 1) * 7919;
    // All of the level's options, as Aegis's room seats a bot (pacing, search budget, ...).
    const levelOptions = createLevelBotOptions({
      engine,
      seat,
      deck: controller.deck,
      seed: botSeed,
      difficulty: controller.difficulty ?? BotDifficulty.STANDARD.value,
      style: controller.style ?? BotStyle.BALANCED.value,
    });
    // Aegis's own real-time pacing waits on the room's client presentation reports,
    // which a local match doesn't have. Pace with a plain think delay instead, the way
    // Aegis's headless harness drives bots, scaled for a person watching.
    const thinkDelay =
      options.botPace === "instant"
        ? () => new Promise<void>((resolve) => setTimeout(resolve, 0))
        : ({ minMs, maxMs }: { minMs: number; maxMs: number }) =>
            new Promise<void>((resolve) => setTimeout(resolve, (minMs + Math.random() * Math.max(0, maxMs - minMs)) * BOT_PACE_SCALE));
    bots[seat] = new BotPlayer(seat, state, (intent) => apply(seat, intent), {
      ...levelOptions,
      seed: botSeed,
      thinkDelay,
      canChooseMainAction: () => mainActionReady(engine),
    });
  }

  for (const seat of SEATS) {
    const controller = options.seats[seat];
    engine.seatPlayer(seat, controller.kind === "bot" ? `bot-${seat}` : `player-${seat}`, {
      displayName: controller.name,
      deck: controller.deck,
    });
  }

  // Per-seat projection, exactly as the room encodes it for each client.
  const encoder = new Encoder(state);
  const targets = SEATS.map((seat) => ({
    seat,
    view: engine.makeStateView(seat)!,
    decoder: new Decoder(new GameState()),
  }));
  engine.installVisibility((ownerSeat, zone, card) => {
    for (const target of targets) engine.exposeCardToView(target.view, target.seat, ownerSeat, zone, card);
  });
  let encodedOnce = false;
  let projectedVersion = -1;

  const project = () => {
    if (projectedVersion === version && encodedOnce) return;
    for (const target of targets) engine.refreshStateView(target.view, target.seat);
    const iterator = { offset: 0 };
    if (encodedOnce) encoder.encode(iterator);
    else encoder.encodeAll(iterator);
    const sharedOffset = iterator.offset;
    for (const target of targets) {
      iterator.offset = sharedOffset;
      const bytes = encodedOnce
        ? encoder.encodeView(target.view, sharedOffset, iterator)
        : encoder.encodeAllView(target.view, sharedOffset, iterator);
      target.decoder.decode(bytes);
    }
    encoder.discardChanges();
    for (const target of targets) engine.forgetWithheldCards(target.view, target.seat);
    encodedOnce = true;
    projectedVersion = version;
  };

  engine.startMatch();
  project();

  // The engine opens a seat's input (main phase entry, the end of an effect)
  // between events, without emitting anything. The room's clients learn of it
  // from the next state patch; here a light watcher turns it into an update.
  // It compares against what the page was last sent, not its own last sample:
  // a main verb's async tail (a digivolve's draw) can open the input again
  // between two samples, after the page heard "busy".
  const inputWatcher = setInterval(() => {
    if (disposed || state.gameOver) {
      clearInterval(inputWatcher);
      return;
    }
    if (inputKey() !== publishedInput) notify();
  }, 50);

  return {
    view(seat) {
      project();
      const view = (targets[seat]!.decoder.state as GameState).toJSON() as SeatView;
      // Who may act right now (undefined while the engine is resolving); not part of Aegis's schema.
      view.inputSeat = engine.inputSeat ?? null;
      // What the engine is busy with while no seat may act (for the table's status and bug reports).
      view.engineBusy = view.inputSeat === null && !state.gameOver ? busyReasons(engine) : [];
      addDigivolutionSources(view);
      return view;
    },
    inputSeat: () => engine.inputSeat,
    decision(seat) {
      const request = decisions[seat];
      if (request === undefined) return undefined;
      return state.pendingDecision?.decisionId === request.decisionId ? request : undefined;
    },
    submit: apply,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      disposed = true;
      clearInterval(inputWatcher);
      for (const bot of bots) bot?.dispose();
      listeners.clear();
    },
  };
}

// Events go to the page as plain data. Some carry engine objects that
// structuredClone refuses, so fall back to their JSON form.
function copyEvent(event: ServerEvent): ServerEvent {
  try {
    return structuredClone(event);
  } catch {
    return JSON.parse(JSON.stringify(event)) as ServerEvent;
  }
}

function busyReasons(engine: GameEngine): string[] {
  const internals = engine as unknown as Record<string, unknown> & { combat?: { isAttacking?: boolean } };
  const reasons: string[] = [];
  if (internals.combat?.isAttacking) reasons.push("attack");
  if (internals.activeWindowToken !== undefined) reasons.push("window");
  if (Number(internals.effectResolutionDepth) > 0) reasons.push("effect");
  if (Number(internals.optionResolutionDepth) > 0) reasons.push("option");
  if (internals.mainEntryPending) reasons.push("mainEntry");
  if (Number(internals.mainVerbContinuationsInFlight) > 0) reasons.push("mainVerb");
  if (internals.pendingBlitzAttack) reasons.push("blitz");
  return reasons;
}
