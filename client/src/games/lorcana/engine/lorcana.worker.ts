// Runs the Lorcana engine (the pinned tcg-engines build) off the main thread.
// The bundle is served from /lorcana/ (copied there by
// `node games/lorcana/build.mjs --client`) and loaded on first use.
import type { DeckCheckResult } from "../../shared/decks/types";
import type { CardInfo, ChoiceAnswer, MatchSnapshot, PrebuiltDeck, Seat, SeatSetup, SeatView, WorkerMessage, WorkerRequest } from "./types";

interface EngineSession {
  actor(): Seat | undefined;
  isBot(seat: Seat): boolean;
  winner(): Seat | undefined;
  stepBot(): { acted: boolean; conceded: boolean };
  actAt(seat: Seat, index: number, stateId: number): { success: boolean; error?: string };
  alterHand(seat: Seat, cardIds: string[], stateId: number): { success: boolean; error?: string };
  choose(seat: Seat, choiceId: string, answer: ChoiceAnswer, stateId: number): { success: boolean; error?: string };
  readonly server: { getStateID(): number };
  passTurn(seat: Seat): { success: boolean; error?: string };
  concede(seat: Seat): { success: boolean; error?: string };
}

interface EngineModule {
  LorcanaSession: new (config: { seed: string; decks: [string, string]; seats: [SeatSetup, SeatSetup] }) => EngineSession;
  seatView(session: EngineSession, seat: Seat): SeatView;
  cardInfo(definitionId: string): CardInfo | undefined;
  PREBUILT_DECKS: PrebuiltDeck[];
  resolveDeck(text: string): { entries: { qty: number }[]; check: { cards: number; unresolved: string[]; malformed: string[] } };
}

/** A Lorcana deck has at least 60 cards. */
const MIN_DECK = 60;

/** The engine's reading of a pasted list, as a verdict: every line known, and at least 60 cards. */
function checkDeck(engine: EngineModule, text: string): DeckCheckResult {
  const { check } = engine.resolveDeck(text);
  const errors = [
    ...check.unresolved.map((name) => `unknown card: ${name}`),
    ...check.malformed.map((line) => `unreadable line: ${line}`),
    ...(check.cards < MIN_DECK ? [`${check.cards} cards; a deck needs at least ${MIN_DECK}`] : []),
  ];
  return { ok: errors.length === 0, cards: check.cards, errors };
}

/** Bot think time between actions, so a person can follow what the bot does. */
const BOT_PACE_MS = 450;

const post = (message: WorkerMessage) => self.postMessage(message);

let enginePromise: Promise<EngineModule> | undefined;
function loadEngine(): Promise<EngineModule> {
  enginePromise ??= (async () => {
    const response = await fetch("/lorcana/engine.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Lorcana engine manifest: HTTP ${response.status}`);
    const manifest = (await response.json()) as { file: string; url?: string };
    // Deploys host the bundle on R2 (`url`); locally it is served from public/.
    const url = manifest.url ?? new URL(`/lorcana/${manifest.file}`, self.location.href).href;
    return (await import(/* @vite-ignore */ url)) as EngineModule;
  })();
  return enginePromise;
}

let session: EngineSession | undefined;
let humanSeats: Seat[] = [];
let sentCards = new Set<string>();
let botTimer: ReturnType<typeof setTimeout> | undefined;
let botStalls = 0;

/** A bot action that leaves the state unchanged this many times in a row is stuck. */
const BOT_STALL_LIMIT = 50;

function publish(engine: EngineModule, rejection?: string) {
  if (!session) return;
  const views: MatchSnapshot["views"] = {};
  const cards: Record<string, CardInfo> = {};
  for (const seat of humanSeats) {
    const view = engine.seatView(session, seat);
    views[seat] = view;
    const shown = Object.values(view.players).flatMap((player) => [...player.hand, ...player.play, ...player.inkwell, ...player.discard]);
    for (const card of [...shown, ...view.choices.flatMap((choice) => choice.cards)]) {
      const id = card.definitionId;
      if (!id || sentCards.has(id)) continue;
      sentCards.add(id);
      const info = engine.cardInfo(id);
      if (info) cards[id] = info;
    }
  }
  post({ type: "snapshot", snapshot: { views, cards, rejection } });
}

/** Lets the bot take its actions one at a time, publishing after each. */
function runBots(engine: EngineModule) {
  clearTimeout(botTimer);
  const current = session;
  const actor = current?.actor();
  if (!current || !actor || !current.isBot(actor)) return;
  botTimer = setTimeout(() => {
    if (session !== current) return;
    try {
      const before = current.server.getStateID();
      current.stepBot();
      botStalls = current.server.getStateID() === before ? botStalls + 1 : 0;
    } catch (error) {
      // Stop and say so; a silent stop would leave "waiting for the AI" forever.
      publish(engine, `The AI stopped: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    if (botStalls >= BOT_STALL_LIMIT) {
      publish(engine, "The AI could not find a move");
      return;
    }
    publish(engine);
    runBots(engine);
  }, BOT_PACE_MS);
}

async function handle(request: WorkerRequest): Promise<unknown> {
  const engine = await loadEngine();
  switch (request.type) {
    case "decks":
      return engine.PREBUILT_DECKS;
    case "checkDeck":
      return checkDeck(engine, request.text);
    case "start": {
      clearTimeout(botTimer);
      botStalls = 0;
      sentCards = new Set();
      humanSeats = (["player_one", "player_two"] as const).filter((_, i) => request.seats[i]!.kind === "human");
      session = new engine.LorcanaSession({ seed: crypto.randomUUID(), decks: request.decks, seats: request.seats });
      publish(engine);
      runBots(engine);
      return true;
    }
    case "act":
    case "alterHand":
    case "choose":
    case "pass":
    case "concede": {
      if (!session) throw new Error("No Lorcana match is running");
      const result =
        request.type === "act" ? session.actAt(request.seat, request.index, request.stateId)
        : request.type === "alterHand" ? session.alterHand(request.seat, request.cardIds, request.stateId)
        : request.type === "choose" ? session.choose(request.seat, request.choiceId, request.answer, request.stateId)
        : request.type === "pass" ? session.passTurn(request.seat)
        : session.concede(request.seat);
      publish(engine, result.success ? undefined : (result.error ?? "The engine refused that action"));
      runBots(engine);
      return result.success;
    }
    case "end":
      clearTimeout(botTimer);
      session = undefined;
      return true;
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  handle(request).then(
    (value) => post({ type: "result", id: request.id, value }),
    (error: unknown) => post({ type: "error", id: request.id, message: error instanceof Error ? error.message : String(error) }),
  );
};
