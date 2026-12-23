import { EngineClient } from "../../shared/EngineClient";
import type { DeckCheckResult } from "../../shared/decks/types";
import type { MatchSnapshot, PrebuiltDeck, PromptAnswer, Seat, SeatSetup, WorkerRequest } from "./types";

type RequestBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Main-thread handle on the One Piece engine worker. One per page visit. */
export class OnePieceEngine extends EngineClient<RequestBody, MatchSnapshot> {
  constructor() {
    super(new Worker(new URL("./onepiece.worker.ts", import.meta.url), { type: "module" }), "One Piece");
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

  answer(seat: Seat, answer: PromptAnswer, stateId: number): Promise<boolean> {
    return this.request({ type: "answer", seat, answer, stateId });
  }

  concede(seat: Seat): Promise<boolean> {
    return this.request({ type: "concede", seat });
  }

  end(): Promise<boolean> {
    return this.request({ type: "end" });
  }
}
