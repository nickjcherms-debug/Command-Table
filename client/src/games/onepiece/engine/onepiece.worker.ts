// Runs the One Piece engine (the pinned tcg-engines build) off the main thread.
// The bundle and card database are served from /onepiece/ (copied there by
// `node games/onepiece/build.mjs --client`) and loaded on first use.
import type { DeckCheckResult } from "../../shared/decks/types";
import type {
  PrebuiltDeck,
  PromptAnswer,
  CardInfo,
  MatchSnapshot,
  Seat,
  SeatSetup,
  SeatView,
  WorkerMessage,
  WorkerRequest,
} from "./types";
import { visibleCardIds } from "./visible";

interface EngineSession {
  actor(): Seat | undefined;
  isBot(seat: Seat): boolean;
  ended(): boolean;
  stateId: number;
  stepBot(): { acted: boolean; error?: string };
  actAt(seat: Seat, index: number, stateId: number): { success: boolean; error?: string };
  answer(seat: Seat, answer: PromptAnswer, stateId: number): { success: boolean; error?: string };
  concede(seat: Seat): { success: boolean; error?: string };
}

interface EngineModule {
  OnePieceSession: new (config: { seed: string; decks: [string, string]; seats: [SeatSetup, SeatSetup] }) => EngineSession;
  seatView(session: EngineSession, seat: Seat): SeatView;
  deckChoices(): PrebuiltDeck[];
  checkDeck(text: string): DeckCheckResult;
}

interface Loaded {
  engine: EngineModule;
  cards: Map<string, CardInfo>;
}

/** Bot think time between actions, so a person can follow what the bot does. */
const BOT_PACE_MS = 350;
/** A bot action that leaves the state unchanged this many times in a row is stuck. */
const BOT_STALL_LIMIT = 50;

const post = (message: WorkerMessage) => self.postMessage(message);

let loading: Promise<Loaded> | undefined;
function load(): Promise<Loaded> {
  loading ??= (async () => {
    const response = await fetch("/onepiece/rules-engine.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`One Piece engine manifest: HTTP ${response.status}`);
    // Deploys host the files on R2 (`url`, `cardsUrl`); locally they are served from public/.
    const manifest = (await response.json()) as { file: string; cards: string; url?: string; cardsUrl?: string };
    const engineUrl = manifest.url ?? new URL(`/onepiece/${manifest.file}`, self.location.href).href;
    const cardsUrl = manifest.cardsUrl ?? new URL(`/onepiece/${manifest.cards}`, self.location.href).href;
    const [engine, db] = await Promise.all([
      import(/* @vite-ignore */ engineUrl) as Promise<EngineModule>,
      fetch(cardsUrl).then((res) => {
        if (!res.ok) throw new Error(`One Piece card database: HTTP ${res.status}`);
        return res.json() as Promise<{ cards: CardInfo[] }>;
      }),
    ]);
    return { engine, cards: new Map(db.cards.map((card) => [card.id, card])) };
  })();
  return loading;
}

let session: EngineSession | undefined;
let humanSeats: Seat[] = [];
let sentCards = new Set<string>();
let botTimer: ReturnType<typeof setTimeout> | undefined;
let botStalls = 0;

function publish({ engine, cards }: Loaded, rejection?: string) {
  if (!session) return;
  const views: MatchSnapshot["views"] = {};
  const fresh: Record<string, CardInfo> = {};
  for (const seat of humanSeats) {
    const view = engine.seatView(session, seat);
    views[seat] = view;
    for (const cardId of visibleCardIds(view)) {
      if (sentCards.has(cardId)) continue;
      sentCards.add(cardId);
      const info = cards.get(cardId);
      if (info) fresh[cardId] = info;
    }
  }
  post({ type: "snapshot", snapshot: { views, cards: fresh, rejection } });
}

/** Lets the bot take its actions one at a time, publishing after each. */
function runBots(loaded: Loaded) {
  clearTimeout(botTimer);
  const current = session;
  const actor = current?.actor();
  if (!current || !actor || !current.isBot(actor)) return;
  botTimer = setTimeout(() => {
    if (session !== current) return;
    let error: string | undefined;
    try {
      const before = current.stateId;
      error = current.stepBot().error;
      botStalls = current.stateId === before ? botStalls + 1 : 0;
    } catch (caught) {
      // Stop and say so; a silent stop would leave "waiting for the AI" forever.
      publish(loaded, `The AI stopped: ${caught instanceof Error ? caught.message : String(caught)}`);
      return;
    }
    if (botStalls >= BOT_STALL_LIMIT) {
      publish(loaded, error ?? "The AI could not find a move");
      return;
    }
    publish(loaded);
    runBots(loaded);
  }, BOT_PACE_MS);
}

async function handle(request: WorkerRequest): Promise<unknown> {
  const loaded = await load();
  switch (request.type) {
    case "decks":
      return loaded.engine.deckChoices();
    case "checkDeck":
      return {
        ...loaded.engine.checkDeck(request.text),
        unimplemented: [...new Set(request.text.toUpperCase().match(/\b[A-Z]+\d*-\d+/g))].filter((id) => loaded.cards.get(id)?.playable === false),
      };
    case "start": {
      clearTimeout(botTimer);
      botStalls = 0;
      sentCards = new Set();
      humanSeats = (["player_one", "player_two"] as const).filter((_, i) => request.seats[i]!.kind === "human");
      session = new loaded.engine.OnePieceSession({ seed: crypto.randomUUID(), decks: request.decks, seats: request.seats });
      publish(loaded);
      runBots(loaded);
      return true;
    }
    case "act":
    case "answer":
    case "concede": {
      if (!session) throw new Error("No One Piece match is running");
      const result =
        request.type === "act"
          ? session.actAt(request.seat, request.index, request.stateId)
          : request.type === "answer"
            ? session.answer(request.seat, request.answer, request.stateId)
            : session.concede(request.seat);
      publish(loaded, result.success ? undefined : (result.error ?? "The engine refused that action"));
      runBots(loaded);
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
