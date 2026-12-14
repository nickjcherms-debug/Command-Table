import { applyAction, createGame, toSnapshot } from "./rules";
import { CARD_MAP } from "../data/catalogProvider";
import type { DeckList, GameAction, GameSnapshot, GameState, Seat } from "./types";

/** Worker-owned mutable match session; public views are generated per seat. */
export class OnePieceSession {
  private state: GameState;

  constructor(decks: [DeckList, DeckList], firstSeat: Seat = 0, seed = Date.now()) {
    this.state = createGame(decks, CARD_MAP, firstSeat, seed);
  }

  snapshot(viewer: Seat = this.state.activeSeat): GameSnapshot {
    return toSnapshot(this.state, CARD_MAP, viewer);
  }

  submit(action: GameAction): GameSnapshot {
    this.state = applyAction(this.state, action, CARD_MAP);
    return this.snapshot(this.state.activeSeat);
  }
}
