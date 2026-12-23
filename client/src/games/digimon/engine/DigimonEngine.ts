import { EngineClient } from "../../shared/EngineClient";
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
  WorkerRequest,
} from "./types";

type RequestBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Main-thread handle on the Digimon engine worker. One per page visit. */
export class DigimonEngine extends EngineClient<RequestBody, MatchSnapshot> {
  constructor() {
    super(new Worker(new URL("./digimon.worker.ts", import.meta.url), { type: "module" }), "Digimon");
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
}
