/** An engine's verdict on a pasted decklist. */
export interface DeckCheckResult {
  ok: boolean;
  /** Cards in the main deck. */
  cards: number;
  /** Why the deck can't be played, in the engine's terms; empty when `ok`. */
  errors: string[];
  /** Cards the engine doesn't fully support yet (the deck still plays). */
  unimplemented?: string[];
  /** A name the list carries (SWUDB JSON has one). */
  name?: string;
}
