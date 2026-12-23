import { EngineClient } from "../../shared/EngineClient";
import type { DeckCheckResult } from "../../shared/decks/types";
import type { LeaderOption, MatchSnapshot, Seat, SeatSetup, SwuAction, WorkerRequest } from "./types";

type RequestBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Main-thread handle on the Star Wars: Unlimited engine worker. One per page visit. */
export class SwuEngine extends EngineClient<RequestBody, MatchSnapshot> {
  constructor() {
    super(new Worker(new URL("./swu.worker.ts", import.meta.url), { type: "module" }), "Star Wars: Unlimited");
  }

  leaders(): Promise<LeaderOption[]> {
    return this.request({ type: "leaders" });
  }

  checkDeck(text: string): Promise<DeckCheckResult> {
    return this.request({ type: "checkDeck", text });
  }

  start(leaders: [string | null, string | null], decks: [string | null, string | null], names: [string, string], seats: [SeatSetup, SeatSetup]): Promise<boolean> {
    return this.request({ type: "start", leaders, decks, names, seats });
  }

  act(seat: Seat, action: SwuAction): Promise<boolean> {
    return this.request({ type: "act", seat, action });
  }

  concede(seat: Seat): Promise<boolean> {
    return this.request({ type: "concede", seat });
  }

  end(): Promise<boolean> {
    return this.request({ type: "end" });
  }
}
