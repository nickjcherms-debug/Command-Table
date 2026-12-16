import type { CardInfo, CustomDeck, DeckCheck, DeckSpec, FabFormat, MatchSnapshot, PrebuiltDeck, Seat, SeatSetup, WorkerMessage, WorkerRequest } from "./types";

type RequestBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Main-thread handle on the Flesh and Blood engine worker. One per page visit. */
export class FabEngine {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  private readonly listeners = new Set<(snapshot: MatchSnapshot) => void>();

  constructor() {
    this.worker = new Worker(new URL("./fab.worker.ts", import.meta.url), { type: "module" });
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
      const error = new Error(event.message || "The Flesh and Blood engine stopped");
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

  cards(): Promise<CardInfo[]> {
    return this.request({ type: "cards" });
  }

  check(deck: CustomDeck): Promise<DeckCheck> {
    return this.request({ type: "check", deck });
  }

  prebuilt(deckId: string): Promise<CustomDeck> {
    return this.request({ type: "prebuilt", deckId });
  }

  importText(text: string, name: string, format: FabFormat): Promise<{ deck: CustomDeck | null; unknown: string[] }> {
    return this.request({ type: "import", text, name, format });
  }

  exportText(deck: CustomDeck): Promise<string> {
    return this.request({ type: "export", deck });
  }

  /** Starts a match; a fixed `seed` replays the same shuffles (the guided first game). */
  start(decks: [DeckSpec, DeckSpec], seats: [SeatSetup, SeatSetup], seed?: string): Promise<boolean> {
    return this.request({ type: "start", decks, seats, ...(seed ? { seed } : {}) });
  }

  act(seat: Seat, index: number, stateId: number): Promise<boolean> {
    return this.request({ type: "act", seat, index, stateId });
  }

  concede(seat: Seat): Promise<boolean> {
    return this.request({ type: "concede", seat });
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
    const error = new Error("The Flesh and Blood engine was closed");
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
    this.listeners.clear();
  }
}
