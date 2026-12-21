import { describe, expect, it } from "vitest";

import type { BracketEstimateOutcome } from "../../bracketEstimate";
import type { BracketEstimate } from "../../../types/bracketEstimate";
import { buildDeck, seededRng, type RolledDeck, type TargetBracket } from "../build";
import { fitToBracket } from "../fit";
import { FLAG } from "../pool";
import { fixturePool } from "./fixturePool";

const pool = fixturePool();
const byName = new Map(pool.map((card) => [card.name, card]));
const gameChangers = (deck: RolledDeck) => deck.cards.filter((card) => byName.get(card.name)!.flags & FLAG.gameChanger).map((card) => card.name);
const total = (deck: RolledDeck) => deck.cards.reduce((sum, card) => sum + card.count, 0);

/** Stand-in for the engine: Game Changers set the floor (0 core, 1-3 upgraded, 4+ optimized). */
async function fakeEstimate(deck: RolledDeck): Promise<BracketEstimateOutcome> {
  const gcs = gameChangers(deck);
  const tier = gcs.length >= 4 ? "optimized" : gcs.length > 0 ? "upgraded" : "core";
  const empty = { count: 0, contributing: [] };
  return {
    kind: "estimate",
    estimate: {
      tier,
      axes: { game_changers: { count: gcs.length, contributing: gcs }, mass_land_denial: empty, extra_turns: empty, efficient_tutors: empty },
    } as unknown as BracketEstimate,
  };
}

const withCards = (deck: RolledDeck, names: string[]): RolledDeck => {
  const cards = [...deck.cards];
  for (const name of names) {
    const index = cards.findIndex((card) => !(byName.get(card.name)!.flags & (FLAG.gameChanger | FLAG.basic)) && !(byName.get(card.name)!.types & 64));
    cards.splice(index, 1, { name, count: 1 });
  }
  return { ...deck, cards };
};

describe("fitToBracket", () => {
  it("swaps out the cards the estimate names when the deck is above the target", async () => {
    const base = buildDeck(pool, 2, seededRng(1));
    const identity = byName.get(base.commander)!.identity;
    const extra = pool.filter((card) => card.flags & FLAG.gameChanger && [...card.identity].every((c) => identity.includes(c))).slice(0, 2).map((card) => card.name);
    expect(extra).toHaveLength(2);
    const over = withCards(base, extra);
    expect(gameChangers(over)).toHaveLength(2);
    const { deck, tier } = await fitToBracket(over, 2, pool, fakeEstimate, seededRng(2));
    expect(gameChangers(deck)).toEqual([]);
    expect(tier).toBe(2);
    expect(total(deck)).toBe(99);
  });

  it("adds Game Changers when a bracket 4 deck reads lower", async () => {
    const base = buildDeck(pool, 2, seededRng(5));
    expect(gameChangers(base)).toEqual([]);
    const { deck, tier } = await fitToBracket(base, 4, pool, fakeEstimate, seededRng(6));
    expect(tier).toBe(4);
    expect(gameChangers(deck).length).toBeGreaterThanOrEqual(4);
    expect(total(deck)).toBe(99);
  });

  it("returns the deck unchecked when the estimate is unavailable", async () => {
    const base = buildDeck(pool, 3, seededRng(9));
    const result = await fitToBracket(base, 3, pool, async () => ({ kind: "card-data-unavailable", reason: "offline" }), seededRng(9));
    expect(result).toEqual({ deck: base, tier: null });
  });

  it("lands 200 rolls in their bracket at least 95% of the time", async () => {
    let fits = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const target = ((seed % 4) + 1) as TargetBracket;
      const { tier } = await fitToBracket(buildDeck(pool, target, seededRng(seed)), target, pool, fakeEstimate, seededRng(seed + 1000));
      if (tier !== null && (target <= 2 ? tier <= 2 : tier === target)) fits++;
    }
    expect(fits).toBeGreaterThanOrEqual(190);
  });
});
