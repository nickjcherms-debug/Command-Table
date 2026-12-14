import type { DeckList, GameAction, GameSnapshot, Seat, OnePieceWorkerRequest, OnePieceWorkerResponse } from "./types";

/** Client for the isolated game worker. The page never owns mutable rule state. */
export class OnePieceEngine {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (snapshot: GameSnapshot | null) => void; reject: (error: Error) => void }>();

  constructor() {
    this.worker = new Worker(new URL("./onepiece.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (event: MessageEvent<OnePieceWorkerResponse>) => {
      const response = event.data;
      const pending = this.pending.get(response.id);
      if (!pending) return;
      this.pending.delete(response.id);
      if (response.type === "result") pending.resolve(response.snapshot);
      else pending.reject(new Error(response.message));
    };
    this.worker.onerror = (event) => this.rejectAll(new Error(event.message || "The One Piece rules worker stopped."));
  }

  start(decks: [DeckList, DeckList], firstSeat: Seat): Promise<GameSnapshot> {
    return this.request({ type: "start", decks, firstSeat }).then((snapshot) => {
      if (!snapshot) throw new Error("The rules worker did not return a game snapshot.");
      return snapshot;
    });
  }

  snapshot(viewer: Seat): Promise<GameSnapshot> {
    return this.request({ type: "snapshot", viewer }).then((snapshot) => {
      if (!snapshot) throw new Error("Start a match before requesting a game snapshot.");
      return snapshot;
    });
  }

  submit(action: GameAction): Promise<GameSnapshot> {
    return this.request({ type: "submit", action }).then((snapshot) => {
      if (!snapshot) throw new Error("The rules worker did not return a game snapshot.");
      return snapshot;
    });
  }

  terminate(): void {
    this.worker.terminate();
    this.rejectAll(new Error("The One Piece rules worker was closed."));
  }

  private request(body: { type: "start"; decks: [DeckList, DeckList]; firstSeat: Seat } | { type: "snapshot"; viewer: Seat } | { type: "submit"; action: GameAction }): Promise<GameSnapshot | null> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...body, id } as OnePieceWorkerRequest);
    });
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }
}
