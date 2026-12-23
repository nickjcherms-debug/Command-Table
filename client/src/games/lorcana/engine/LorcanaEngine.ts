import { EngineClient } from "../../shared/EngineClient";
import type { DeckCheckResult } from "../../shared/decks/types";
import type { ChoiceAnswer, MatchSnapshot, PrebuiltDeck, Seat, SeatSetup, WorkerRequest } from "./types";

type RequestBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Main-thread handle on the Lorcana engine worker. One per page visit. */
export class LorcanaEngine extends EngineClient<RequestBody, MatchSnapshot> {
  constructor() {
    super(new Worker(new URL("./lorcana.worker.ts", import.meta.url), { type: "module" }), "Lorcana");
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
}
