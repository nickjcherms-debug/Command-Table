import { describe, expect, it } from "vitest";

import { seededRng } from "../../deckGenerator/build";
import { drawHand, landCountOdds } from "../sampleHand";

const deck = [{ name: "Swamp", count: 36 }, ...Array.from({ length: 63 }, (_, i) => ({ name: `Spell ${i}`, count: 1 }))];

describe("drawHand", () => {
  it("draws seven distinct cards from the deck, repeated basics counted by copy", () => {
    const hand = drawHand(deck, seededRng(1));
    expect(hand).toHaveLength(7);
    const spells = hand.filter((name) => name !== "Swamp");
    expect(new Set(spells).size).toBe(spells.length);
    for (const name of hand) expect(deck.some((card) => card.name === name)).toBe(true);
  });

  it("is repeatable for a seed and varies across seeds", () => {
    expect(drawHand(deck, seededRng(5))).toEqual(drawHand(deck, seededRng(5)));
    expect(drawHand(deck, seededRng(5))).not.toEqual(drawHand(deck, seededRng(6)));
  });

  it("draws the whole deck when it holds fewer cards than a hand", () => {
    expect(drawHand([{ name: "Island", count: 3 }], seededRng(1)).sort()).toEqual(["Island", "Island", "Island"]);
  });
});

describe("landCountOdds", () => {
  it("gives the chance of each land count in an opening hand, summing to 1", () => {
    const odds = landCountOdds(99, 36);
    expect(odds).toHaveLength(8);
    expect(odds.reduce((sum, p) => sum + p, 0)).toBeCloseTo(1, 10);
    // Hypergeometric P(X = 3) for 36 lands in 99 cards, 7 drawn.
    expect(odds[3]).toBeCloseTo(0.2857, 4);
  });

  it("handles decks with no lands or only lands", () => {
    expect(landCountOdds(60, 0)[0]).toBe(1);
    expect(landCountOdds(7, 7)[7]).toBe(1);
  });
});
