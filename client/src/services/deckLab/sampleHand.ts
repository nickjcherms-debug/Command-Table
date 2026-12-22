/**
 * Deck Lab sample hands: a random opening hand from a deck list, and the odds
 * of each land count in it. Plain probability over the list; no game rules.
 */
export const HAND_SIZE = 7;

/** A random hand of up to seven cards, one entry per copy drawn. */
export function drawHand(cards: readonly { name: string; count: number }[], rng: () => number, size = HAND_SIZE): string[] {
  const pile = cards.flatMap((card) => Array<string>(card.count).fill(card.name));
  // Partial Fisher-Yates: only the first `size` positions need shuffling.
  for (let i = 0; i < Math.min(size, pile.length); i++) {
    const j = i + Math.floor(rng() * (pile.length - i));
    [pile[i], pile[j]] = [pile[j]!, pile[i]!];
  }
  return pile.slice(0, size);
}

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) result = (result * (n - i + 1)) / i;
  return result;
}

/** Chance of drawing exactly 0..7 lands in an opening hand (hypergeometric). */
export function landCountOdds(deckSize: number, lands: number, handSize = HAND_SIZE): number[] {
  const total = choose(deckSize, handSize);
  return Array.from({ length: handSize + 1 }, (_, k) => choose(lands, k) * choose(deckSize - lands, handSize - k) / total);
}
