import type {
  CardInfo,
  CardSearch,
  CardSearchResult,
  DeckCheck,
  DeckImport,
  Decklist,
  Intent,
  IntentResult,
  MatchLog,
  MatchSnapshot,
  PrebuiltDeck,
  Seat,
  SeatSetup,
  WorkerMessage,
  WorkerRequest,
} from "./types";

type RequestBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Main-thread handle on the Digimon engine worker. One per page visit. */
export class DigimonEngine {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  private readonly listeners = new Set<(snapshot: MatchSnapshot) => void>();

  constructor() {
    this.worker = new Worker(new URL("./digimon.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.type === "snapshot") {
        for (const listener of this.listeners) listener(message.snapshot);
        return;
      }
      const entry = this.pending.get(message.id);
      if (!entry) return;
      this.pending.delete(message.id);
      if (message.type === "result") entry.resolve(message.value);
      else entry.reject(new Error(message.message));
    };
    this.worker.onerror = (event) => {
      const error = new Error(event.message || "The Digimon engine stopped");
      for (const entry of this.pending.values()) entry.reject(error);
      this.pending.clear();
    };
  }

  private request<T>(body: RequestBody): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      this.worker.postMessage({ ...body, id } as WorkerRequest);
    });
  }

  decks(): Promise<PrebuiltDeck[]> {
    return this.request({ type: "decks" });
  }

  cards(cardIds: string[]): Promise<Record<string, CardInfo>> {
    return this.request({ type: "cards", cardIds });
  }

  start(seed: number, seats: [SeatSetup, SeatSetup]): Promise<boolean> {
    return this.request({ type: "start", seed, seats });
  }

  submit(seat: Seat, intent: Intent): Promise<IntentResult> {
    return this.request({ type: "submit", seat, intent });
  }

  /** The running match's seed, seats and intents (see MatchLog). */
  log(): Promise<MatchLog | null> {
    return this.request({ type: "log" });
  }

  searchCards(query: CardSearch): Promise<CardSearchResult> {
    return this.request({ type: "searchCards", query });
  }

  checkDeck(deck: Decklist): Promise<DeckCheck> {
    return this.request({ type: "checkDeck", deck });
  }

  importDeck(text: string): Promise<DeckImport> {
    return this.request({ type: "importDeck", text });
  }

  exportDeck(deck: Decklist & { name?: string }): Promise<string> {
    return this.request({ type: "exportDeck", deck });
  }

  end(): Promise<boolean> {
    return this.request({ type: "end" });
  }

  onSnapshot(listener: (snapshot: MatchSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  terminate(): void {
    this.worker.terminate();
    const error = new Error("The Digimon engine was closed");
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
    this.listeners.clear();
  }
}
