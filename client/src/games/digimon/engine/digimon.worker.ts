// Runs the Digimon engine (the pinned Aegis build) off the main thread.
// The bundle is served from /digimon/ (copied there by
// `node games/digimon/build.mjs --client`) and loaded on first use.
import type {
  CardInfo,
  CardSearch,
  CardSearchResult,
  DeckCheck,
  DeckImport,
  Decklist,
  DecisionRequest,
  EngineEvent,
  Intent,
  IntentResult,
  MatchLog,
  MatchSnapshot,
  PrebuiltDeck,
  Seat,
  SeatSetup,
  SeatView,
  WorkerMessage,
  WorkerRequest,
} from "./types";

interface EngineSession {
  view(seat: Seat): SeatView;
  decision(seat: Seat): DecisionRequest | undefined;
  submit(seat: Seat, intent: Intent): IntentResult;
  subscribe(listener: (update: { events: EngineEvent[]; rejections: MatchSnapshot["rejections"] }) => void): () => void;
  dispose(): void;
}

interface EngineModule {
  createSession(options: {
    seed: number;
    seats: [EngineSeat, EngineSeat];
    botPace?: "realtime" | "instant";
  }): EngineSession;
  cardInfo(cardId: string, artId?: string): CardInfo | null;
  prebuiltDecks(): PrebuiltDeck[];
  searchCards(query: CardSearch): CardSearchResult;
  checkDeck(deck: Decklist): DeckCheck;
  importDeckList(text: string): DeckImport;
  exportDeckList(deck: Decklist & { name?: string }): string;
}

type EngineSeat =
  | { kind: "human"; name: string; deck: { mainDeck: string[]; eggDeck: string[] } }
  | { kind: "bot"; name: string; deck: { mainDeck: string[]; eggDeck: string[] }; difficulty: string };

const post = (message: WorkerMessage) => self.postMessage(message);

let enginePromise: Promise<EngineModule> | undefined;
function loadEngine(): Promise<EngineModule> {
  enginePromise ??= (async () => {
    const response = await fetch("/digimon/engine.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Digimon engine manifest: HTTP ${response.status}`);
    const manifest = (await response.json()) as { file: string; url?: string };
    // Deployed: `url` points at R2 (scripts/deploy-cf.sh). Local dev: the file in
    // public/, as an absolute URL so the dev server serves it as-is.
    const url = manifest.url ?? new URL(`/digimon/${manifest.file}`, self.location.href).href;
    return (await import(/* @vite-ignore */ url)) as EngineModule;
  })();
  return enginePromise;
}

let session: EngineSession | undefined;
let unsubscribe: (() => void) | undefined;
let humanSeats: Seat[] = [];
let sentCardIds = new Set<string>();
// Seed, seats and every intent, so a stalled match can be replayed (issue #47).
let matchLog: MatchLog | undefined;

function collectCardIds(view: SeatView, decision: DecisionRequest | undefined, into: Set<string>) {
  const add = (cardId: string | undefined) => {
    if (cardId) into.add(cardId);
  };
  for (const player of view.players) {
    for (const card of player.hand ?? []) add(card.cardId);
    for (const card of player.security ?? []) add(card.cardId);
    for (const card of player.trash) add(card.cardId);
    for (const permanent of [...player.battleArea, ...(player.breeding ? [player.breeding] : [])]) {
      add(permanent.topCard.cardId);
      for (const card of [...permanent.stack, ...permanent.linked]) add(card.cardId);
    }
  }
  if (decision) {
    add(decision.sourceCardId);
    for (const card of decision.options?.visibleCards ?? []) add(card.cardId);
    for (const cardId of decision.options?.triggerCardIds ?? []) add(cardId);
  }
}

const EVENT_CARD_FIELDS = ["cardId", "sourceCardId", "attackerCardId", "revealedCardId"] as const;

function snapshot(engine: EngineModule, update: Pick<MatchSnapshot, "events" | "rejections">): MatchSnapshot {
  const views: MatchSnapshot["views"] = {};
  const decisions: MatchSnapshot["decisions"] = {};
  const seen = new Set<string>();
  for (const seat of humanSeats) {
    const view = session!.view(seat);
    const decision = session!.decision(seat);
    views[seat] = view;
    if (decision) decisions[seat] = decision;
    collectCardIds(view, decision, seen);
  }
  for (const event of update.events) {
    for (const field of EVENT_CARD_FIELDS) {
      const value = event[field];
      if (typeof value === "string" && value.length > 0) seen.add(value);
    }
  }
  const cards: Record<string, CardInfo> = {};
  for (const cardId of seen) {
    if (sentCardIds.has(cardId)) continue;
    const info = engine.cardInfo(cardId);
    if (info) cards[cardId] = info;
    sentCardIds.add(cardId);
  }
  return { views, decisions, events: update.events, rejections: update.rejections, cards };
}

async function handle(request: WorkerRequest): Promise<unknown> {
  const engine = await loadEngine();
  switch (request.type) {
    case "decks":
      return engine.prebuiltDecks();
    case "cards": {
      const cards: Record<string, CardInfo> = {};
      for (const cardId of request.cardIds) {
        const info = engine.cardInfo(cardId);
        if (info) cards[cardId] = info;
      }
      return cards;
    }
    case "start": {
      unsubscribe?.();
      session?.dispose();
      sentCardIds = new Set();
      humanSeats = ([0, 1] as const).filter((seat) => request.seats[seat].kind === "human");
      const seats = request.seats.map(toEngineSeat) as [EngineSeat, EngineSeat];
      matchLog = { seed: request.seed, seats, intents: [] };
      session = engine.createSession({ seed: request.seed, seats });
      unsubscribe = session.subscribe((update) => post({ type: "snapshot", snapshot: snapshot(engine, update) }));
      post({ type: "snapshot", snapshot: snapshot(engine, { events: [], rejections: [] }) });
      return true;
    }
    case "submit":
      if (!session) throw new Error("No Digimon match is running");
      matchLog?.intents.push({ seat: request.seat, intent: request.intent });
      return session.submit(request.seat, request.intent);
    case "log":
      return matchLog ?? null;
    case "searchCards":
      return engine.searchCards(request.query);
    case "checkDeck":
      return engine.checkDeck(request.deck);
    case "importDeck":
      return engine.importDeckList(request.text);
    case "exportDeck":
      return engine.exportDeckList(request.deck);
    case "end":
      unsubscribe?.();
      session?.dispose();
      session = undefined;
      unsubscribe = undefined;
      return true;
  }
}

function toEngineSeat(seat: SeatSetup): EngineSeat {
  return seat.kind === "bot"
    ? { kind: "bot", name: seat.name, deck: seat.deck, difficulty: seat.difficulty }
    : { kind: "human", name: seat.name, deck: seat.deck };
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  handle(request).then(
    (value) => post({ type: "result", id: request.id, value }),
    (error: unknown) => post({ type: "error", id: request.id, message: error instanceof Error ? error.message : String(error) }),
  );
};
