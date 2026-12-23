import { EngineClient } from "../../shared/EngineClient";
import type { DeckCheckResult } from "../../shared/decks/types";
import type { MatchSnapshot, Seat, SeatSetup, WorkerRequest } from "./types";

type RequestBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Main-thread handle on the Gundam engine worker. One per page visit. */
export class GundamEngine extends EngineClient<RequestBody, MatchSnapshot> {
  constructor() {
    super(new Worker(new URL("./gundam.worker.ts", import.meta.url), { type: "module" }), "Gundam");
  }

  decks(): Promise<string[]> {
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

  concede(seat: Seat): Promise<boolean> {
    return this.request({ type: "concede", seat });
  }

  end(): Promise<boolean> {
    return this.request({ type: "end" });
  }
}
