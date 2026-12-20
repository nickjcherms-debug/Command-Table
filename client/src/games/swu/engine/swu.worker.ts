// Runs the Star Wars: Unlimited engine (Karabast's forceteki, pinned build)
// off the main thread. The bundle and card data are served from /swu/ (copied
// there by `node games/swu/build.mjs --client`) and loaded on first use.
import type {
  CardInfo,
  CardView,
  LeaderOption,
  MatchSnapshot,
  Seat,
  SeatSetup,
  SeatView,
  SwuAction,
  WorkerMessage,
  WorkerRequest,
} from "./types";
import { SEATS } from "./types";

interface EngineSession {
  actors(): Seat[];
  isBot(seat: Seat): boolean;
  ended(): boolean;
  seatView(seat: Seat): SeatView;
  stepBot(): { acted: boolean };
  act(seat: Seat, action: SwuAction): { success: boolean; error?: string };
  concede(seat: Seat): { success: boolean; error?: string };
}

/** The card data file: forceteki's card folder as one JSON document. */
interface CardData {
  cards: Record<string, CardInfo & { internalName: string }>;
}

interface EngineModule {
  MemoryCardDataGetter: { fromBundle(data: CardData): unknown };
  SwuSession: {
    create(config: {
      seed: string;
      getter: unknown;
      leaders: [string | null, string | null];
      names: [string, string];
      seats: [SeatSetup, SeatSetup];
    }): Promise<EngineSession>;
  };
  listLeaders(getter: unknown): Promise<LeaderOption[]>;
}

interface Loaded {
  engine: EngineModule;
  getter: unknown;
  cards: Map<string, CardInfo>;
}

/** Bot think time between answers, so a person can follow what the bot does. */
const BOT_PACE_MS = 350;
/** Bot answers in a row before the worker stops and says the AI is stuck. */
const BOT_STEP_LIMIT = 2000;

const post = (message: WorkerMessage) => self.postMessage(message);

let loading: Promise<Loaded> | undefined;
function load(): Promise<Loaded> {
  loading ??= (async () => {
    const response = await fetch("/swu/engine.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Star Wars: Unlimited engine manifest: HTTP ${response.status}`);
    // Deploys host the files on R2 (`url`, `cardsUrl`); locally they are served from public/.
    const manifest = (await response.json()) as { file: string; cards: string; url?: string; cardsUrl?: string };
    const engineUrl = manifest.url ?? new URL(`/swu/${manifest.file}`, self.location.href).href;
    const cardsUrl = manifest.cardsUrl ?? new URL(`/swu/${manifest.cards}`, self.location.href).href;
    const [module, data] = await Promise.all([
      import(/* @vite-ignore */ engineUrl) as Promise<EngineModule | { default: EngineModule }>,
      fetch(cardsUrl).then((res) => {
        if (!res.ok) throw new Error(`Star Wars: Unlimited card data: HTTP ${res.status}`);
        return res.json() as Promise<CardData>;
      }),
    ]);
    // The bundle is CommonJS wrapped as ESM, so its exports sit on `default`.
    const engine = "default" in module ? module.default : module;
    const cards = new Map<string, CardInfo>();
    for (const card of Object.values(data.cards)) {
      if (cards.has(card.id)) continue;
      const { id, title, subtitle, cost, power, hp, text, deployBox, epicAction, traits, keywords, aspects, types, arena } = card;
      cards.set(id, { id, title, subtitle, cost, power, hp, text, deployBox, epicAction, traits, keywords, aspects, types, arena });
    }
    return { engine, getter: engine.MemoryCardDataGetter.fromBundle(data), cards };
  })();
  return loading;
}

let session: EngineSession | undefined;
let humanSeats: Seat[] = [];
let sentCards = new Set<string>();
let botTimer: ReturnType<typeof setTimeout> | undefined;
let botSteps = 0;

/** Card ids a seat can see: every face-up card in its view. */
function visibleCardIds(view: SeatView): string[] {
  const out: string[] = [];
  const add = (card: CardView | undefined) => {
    if (!card) return;
    if (card.id) out.push(card.id);
    card.upgrades?.forEach(add);
    card.capturedUnits?.forEach(add);
  };
  for (const player of Object.values(view.players)) {
    for (const shown of player.promptState?.displayCards ?? []) if (shown.id) out.push(shown.id);
    add(player.base);
    player.leaders.forEach(add);
    for (const pile of Object.values(player.cardPiles)) pile?.forEach(add);
  }
  return out;
}

function publish({ cards }: Loaded, rejection?: string) {
  if (!session) return;
  const views: MatchSnapshot["views"] = {};
  const fresh: Record<string, CardInfo> = {};
  for (const seat of humanSeats) {
    const view = session.seatView(seat);
    views[seat] = view;
    for (const id of visibleCardIds(view)) {
      if (sentCards.has(id)) continue;
      sentCards.add(id);
      const info = cards.get(id);
      if (info) fresh[id] = info;
    }
  }
  post({ type: "snapshot", snapshot: { views, cards: fresh, rejection } });
}

/** Lets the bot answer one prompt at a time, publishing after each. */
function runBots(loaded: Loaded) {
  clearTimeout(botTimer);
  const current = session;
  if (!current || current.ended() || !current.actors().some((seat) => current.isBot(seat))) {
    botSteps = 0;
    return;
  }
  botTimer = setTimeout(() => {
    if (session !== current) return;
    try {
      current.stepBot();
    } catch (caught) {
      // Stop and say so; a silent stop would leave "waiting for the AI" forever.
      publish(loaded, `The AI stopped: ${caught instanceof Error ? caught.message : String(caught)}`);
      return;
    }
    botSteps += 1;
    if (botSteps >= BOT_STEP_LIMIT) {
      publish(loaded, "The AI could not finish its turn");
      return;
    }
    publish(loaded);
    runBots(loaded);
  }, BOT_PACE_MS);
}

async function handle(request: WorkerRequest): Promise<unknown> {
  const loaded = await load();
  switch (request.type) {
    case "leaders":
      return loaded.engine.listLeaders(loaded.getter);
    case "start": {
      clearTimeout(botTimer);
      botSteps = 0;
      sentCards = new Set();
      humanSeats = SEATS.filter((_, i) => request.seats[i]!.kind === "human");
      session = await loaded.engine.SwuSession.create({
        seed: crypto.randomUUID(),
        getter: loaded.getter,
        leaders: request.leaders,
        names: request.names,
        seats: request.seats,
      });
      publish(loaded);
      runBots(loaded);
      return true;
    }
    case "act":
    case "concede": {
      if (!session) throw new Error("No Star Wars: Unlimited match is running");
      let result: { success: boolean; error?: string };
      try {
        result = request.type === "act" ? session.act(request.seat, request.action) : session.concede(request.seat);
      } catch (caught) {
        result = { success: false, error: caught instanceof Error ? caught.message : String(caught) };
      }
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
