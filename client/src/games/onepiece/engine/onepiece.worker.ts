// Runs the One Piece engine (the pinned tcg-engines build) off the main thread.
// The bundle and card database are served from /onepiece/ (copied there by
// `node games/onepiece/build.mjs --client`) and loaded on first use.
import type {
  CardInfo,
  CustomDeck,
  DeckCheck,
  DeckSpec,
  MatchSnapshot,
  PrebuiltDeck,
  ProjectedCard,
  RandomDeckOptions,
  RandomThemes,
  PromptAnswer,
  Seat,
  SeatSetup,
  SeatView,
  WorkerMessage,
  WorkerRequest,
} from "./types";

type Result = { success: boolean; error?: string };

interface EngineSession {
  actor(): Seat | undefined;
  isBot(seat: Seat): boolean;
  ended(): boolean;
  stateId(): number;
  stepBot(): { acted: boolean; error?: string };
  actAt(seat: Seat, index: number, stateId: number): Result;
  answer(seat: Seat, stateId: number, answer: PromptAnswer): Result;
  concede(seat: Seat): Result;
}

interface EngineModule {
  OnePieceSession: new (config: { seed: string; decks: [DeckSpec, DeckSpec]; seats: [SeatSetup, SeatSetup] }) => EngineSession;
  seatView(session: EngineSession, seat: Seat): SeatView;
  checkDeck(deck: CustomDeck): DeckCheck;
  prebuiltAsCustom(deckId: string): CustomDeck;
  importDeckText(text: string, name: string): { deck: CustomDeck | null; unknown: string[] };
  exportDeckText(deck: CustomDeck): string;
  randomDeck(options: RandomDeckOptions): { deck: CustomDeck; check: DeckCheck };
  randomDeckThemes(): RandomThemes;
  PREBUILT_DECKS: PrebuiltDeck[];
}

interface Loaded {
  engine: EngineModule;
  cards: Map<string, CardInfo>;
}

/** Bot think time between actions, so a person can follow what the bot does. */
const BOT_PACE_MS = 450;
/** A bot action that leaves the state unchanged this many times in a row is stuck. */
const BOT_STALL_LIMIT = 50;

const post = (message: WorkerMessage) => self.postMessage(message);

let loading: Promise<Loaded> | undefined;
function load(): Promise<Loaded> {
  loading ??= (async () => {
    const response = await fetch("/onepiece/engine.json", { cache: "no-cache" });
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

function visibleCards(view: SeatView): ProjectedCard[] {
  const out: ProjectedCard[] = [];
  for (const player of Object.values(view.players)) {
    out.push(player.leader, ...player.characters.filter((card): card is ProjectedCard => card !== null), ...player.hand, ...player.trash, ...player.life);
    if (player.stage) out.push(player.stage);
    if (player.deckTop) out.push(player.deckTop);
  }
  return out;
}

function publish({ engine, cards }: Loaded, rejection?: string) {
  if (!session) return;
  const views: MatchSnapshot["views"] = {};
  const fresh: Record<string, CardInfo> = {};
  for (const seat of humanSeats) {
    const view = engine.seatView(session, seat);
    views[seat] = view;
    for (const card of visibleCards(view)) {
      if (!card.cardId || sentCards.has(card.cardId)) continue;
      sentCards.add(card.cardId);
      const info = cards.get(card.cardId);
      if (info) fresh[card.cardId] = info;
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
      const before = current.stateId();
      error = current.stepBot().error;
      botStalls = current.stateId() === before ? botStalls + 1 : 0;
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
      return loaded.engine.PREBUILT_DECKS;
    case "cards":
      return [...loaded.cards.values()];
    case "check":
      return loaded.engine.checkDeck(request.deck);
    case "prebuilt":
      return loaded.engine.prebuiltAsCustom(request.deckId);
    case "import":
      return loaded.engine.importDeckText(request.text, request.name);
    case "export":
      return loaded.engine.exportDeckText(request.deck);
    case "themes":
      return loaded.engine.randomDeckThemes();
    case "random":
      return loaded.engine.randomDeck(request.options);
    case "start": {
      clearTimeout(botTimer);
      botStalls = 0;
      sentCards = new Set();
      humanSeats = (["south", "north"] as const).filter((_, i) => request.seats[i]!.kind === "human");
      session = new loaded.engine.OnePieceSession({ seed: request.seed ?? crypto.randomUUID(), decks: request.decks, seats: request.seats });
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
            ? session.answer(request.seat, request.stateId, request.answer)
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
