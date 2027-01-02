import type { BracketEstimateOutcome } from "../bracketEstimate";
import type { CommanderBracketTier } from "../../types/bracketEstimate";
import { BRACKET_TIER_NUMERIC } from "../../types/bracketEstimate";
import { pickRanked, type RolledDeck, type TargetBracket } from "./build";
import { FLAG, ROLE, TYPE, type PoolCard } from "./pool";

export type DeckEstimator = (deck: RolledDeck, target: TargetBracket) => Promise<BracketEstimateOutcome>;

export const TARGET_TIER: Record<TargetBracket, CommanderBracketTier> = { 1: "exhibition", 2: "core", 3: "upgraded", 4: "optimized" };

const ROUNDS = 3;
const JOBS = ROLE.ramp | ROLE.draw | ROLE.removal | ROLE.wipe;
/** Cards that push a deck up a bracket; never added when bringing one down. */
const RAISES = ROLE.tutor | ROLE.extraTurn | ROLE.landDenial;

/**
 * Brings a rolled deck into its bracket using the engine's own reading: cards
 * the estimate names as raising the bracket are swapped for plain ones, and a
 * deck reading too low gains Game Changers. Brackets 1 and 2 differ only by
 * intent, so any reading of 2 or less fits either. With no estimate (card data
 * not loaded) the deck comes back as built, with `tier: null`.
 */
export async function fitToBracket(
  deck: RolledDeck,
  target: TargetBracket,
  pool: PoolCard[],
  estimate: DeckEstimator,
  rng: () => number,
): Promise<{ deck: RolledDeck; tier: 1 | 2 | 3 | 4 | 5 | null }> {
  const byName = new Map(pool.map((card) => [card.name, card]));
  const commander = byName.get(deck.commander);
  const inIdentity = (card: PoolCard) => [...card.identity].every((color) => commander?.identity.includes(color) ?? true);
  const ranked = [...pool].sort((a, b) => a.rank - b.rank);
  const removed = new Set<string>();
  let current = deck;

  for (let round = 0; ; round++) {
    const outcome = await estimate(current, target);
    if (outcome.kind !== "estimate") return { deck: current, tier: null };
    const tier = BRACKET_TIER_NUMERIC[outcome.estimate.tier];
    if ((target <= 2 ? tier <= 2 : tier === target) || round === ROUNDS) return { deck: current, tier };

    const inDeck = new Set(current.cards.map((card) => card.name));
    const spare = (match: (card: PoolCard) => boolean) =>
      ranked.filter((card) => card !== commander && !inDeck.has(card.name) && !removed.has(card.name) && inIdentity(card) && match(card));

    if (tier > target) {
      const { axes, combos } = outcome.estimate;
      const named = new Set([
        ...Object.values(axes).flatMap((axis) => axis?.contributing ?? []),
        ...(combos ?? []).flatMap((combo) => combo.pieces.map((piece) => piece.display)),
      ]);
      named.delete(deck.commander);
      const plain = spare((card) => !(card.flags & (FLAG.gameChanger | FLAG.basic)) && !(card.roles & RAISES) && !(card.types & TYPE.land));
      current = {
        ...current,
        cards: current.cards.map((card) => {
          if (!named.has(card.name)) return card;
          removed.add(card.name);
          // Something that does the same job at about the same cost, so the deck keeps its shape.
          const old = byName.get(card.name);
          const open = plain.filter((candidate) => !inDeck.has(candidate.name));
          const alike = open.filter((candidate) => old && Math.abs(candidate.cmc - old.cmc) <= 1 && (candidate.roles & JOBS) === (old.roles & JOBS));
          const replacement = pickRanked(alike.length ? alike : open, rng);
          if (!replacement) return card;
          inDeck.add(replacement.name);
          return { name: replacement.name, count: 1 };
        }),
      };
    } else {
      // Reads too low: swap the least played spells for popular Game Changers.
      const have = outcome.estimate.axes.game_changers?.count ?? 0;
      const want = target === 4 ? 4 - have : 1;
      const additions = spare((card) => (card.flags & FLAG.gameChanger) !== 0 && !(card.types & TYPE.land)).slice(0, Math.max(want, 1));
      const swappable = current.cards
        .filter((card) => card.count === 1 && byName.get(card.name) && !(byName.get(card.name)!.flags & FLAG.gameChanger) && !(byName.get(card.name)!.types & TYPE.land))
        .sort((a, b) => byName.get(b.name)!.rank - byName.get(a.name)!.rank)
        .slice(0, additions.length)
        .map((card) => card.name);
      additions.length = swappable.length;
      const cards = current.cards.filter((card) => !swappable.includes(card.name));
      current = { ...current, cards: [...cards, ...additions.map((card) => ({ name: card.name, count: 1 }))] };
    }
  }
}
