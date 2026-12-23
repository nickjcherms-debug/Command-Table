import type { DeckCheckResult } from "../../shared/decks/types";
import type { ChoiceAnswer, MatchSnapshot, PrebuiltDeck, Seat, SeatSetup, WorkerMessage, WorkerRequest } from "./types";

type RequestBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Main-thread handle on the Lorcana engine worker. One per page visit. */
export class LorcanaEngine {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  private readonly listeners = new Set<(snapshot: MatchSnapshot) => void>();

  constructor() {
    this.worker = new Worker(new URL("./lorcana.worker.ts", import.meta.url), { type: "module" });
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
      const error = new Error(event.message || "The Lorcana engine stopped");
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

  checkDeck(text: string): Promise<DeckCheckResult> {
    return this.request({ type: "checkDeck", text });
  }

  start(decks: [string, string], seats: [SeatSetup, SeatSetup]): Promise<boolean> {
    return this.request({ type: "start", decks, seats });
  }

  act(seat: Seat, index: number, stateId: number): Promise<boolean> {
    return this.request({ type: "act", seat, index, stateId });
  }

  /** The mulligan: the cards put back, none to keep the hand. */
  alterHand(seat: Seat, cardIds: string[], stateId: number): Promise<boolean> {
    return this.request({ type: "alterHand", seat, cardIds, stateId });
  }

  /** Answers what an effect asks. */
  choose(seat: Seat, choiceId: string, answer: ChoiceAnswer, stateId: number): Promise<boolean> {
    return this.request({ type: "choose", seat, choiceId, answer, stateId });
  }

  pass(seat: Seat): Promise<boolean> {
    return this.request({ type: "pass", seat });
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
    const error = new Error("The Lorcana engine was closed");
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
    this.listeners.clear();
  }
}
