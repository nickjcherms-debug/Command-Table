// The engine's own tested deck lists (the ones its bot strategies are tuned
// on), read from the pinned upstream at build time.
import { DECK_FIXTURES } from "#lorcana-decks";

export interface PrebuiltDeck {
  id: string;
  name: string;
  /** "N Card Name - Subtitle" per line. */
  cards: string;
}

export const PREBUILT_DECKS: PrebuiltDeck[] = DECK_FIXTURES.map(({ id, name, cards }) => ({ id, name, cards }));
