import type { CardInfo, CustomDeck, DeckCheck, DeckSpec, MatchSnapshot, PrebuiltDeck, PromptAnswer, RandomDeckOptions, RandomThemes, Seat, SeatSetup, WorkerMessage, WorkerRequest } from "./types";

type RequestBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Main-thread handle on the One Piece engine worker. One per page visit. */
export class OnePieceEngine {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  private readonly listeners = new Set<(snapshot: MatchSnapshot) => void>();

  constructor() {
    this.worker = new Worker(new URL("./onepiece.worker.ts", import.meta.url), { type: "module" });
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
      const error = new Error(event.message || "The One Piece engine stopped");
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

  importText(text: string, name: string): Promise<{ deck: CustomDeck | null; unknown: string[] }> {
    return this.request({ type: "import", text, name });
  }

  exportText(deck: CustomDeck): Promise<string> {
    return this.request({ type: "export", deck });
  }

  themes(): Promise<RandomThemes> {
    return this.request({ type: "themes" });
  }

  random(options: RandomDeckOptions): Promise<{ deck: CustomDeck; check: DeckCheck }> {
    return this.request({ type: "random", options });
  }

  /** Starts a match; a fixed `seed` replays the same shuffles (the guided first game). */
  start(decks: [DeckSpec, DeckSpec], seats: [SeatSetup, SeatSetup], seed?: string): Promise<boolean> {
    return this.request({ type: "start", decks, seats, ...(seed ? { seed } : {}) });
  }

  act(seat: Seat, index: number, stateId: number): Promise<boolean> {
    return this.request({ type: "act", seat, index, stateId });
  }

  answer(seat: Seat, stateId: number, answer: PromptAnswer): Promise<boolean> {
    return this.request({ type: "answer", seat, stateId, answer });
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
    const error = new Error("The One Piece engine was closed");
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
    this.listeners.clear();
  }
}
