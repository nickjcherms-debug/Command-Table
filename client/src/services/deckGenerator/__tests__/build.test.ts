import { describe, expect, it } from "vitest";

import { buildDeck, seededRng, type RolledDeck, type TargetBracket } from "../build";
import { FLAG, ROLE, type PoolCard } from "../pool";
import { fixturePool } from "./fixturePool";

const pool = fixturePool();
const byName = new Map(pool.map((card) => [card.name, card]));
const total = (deck: RolledDeck) => deck.cards.reduce((sum, card) => sum + card.count, 0);
const named = (deck: RolledDeck) => deck.cards.map((card) => byName.get(card.name)!);
const roll = (target: TargetBracket, seed: number, cards: PoolCard[] = pool) => buildDeck(cards, target, seededRng(seed));

describe("buildDeck", () => {
  it("builds 99 cards around a legal commander", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const deck = roll(3, seed);
      expect(byName.get(deck.commander)!.flags & 1).toBe(1);
      expect(total(deck)).toBe(99);
      expect(deck.cards.some((card) => card.name === deck.commander)).toBe(false);
    }
  });

  it("is singleton apart from basic lands", () => {
    const deck = roll(3, 7);
    for (const card of deck.cards) if (card.count > 1) expect(byName.get(card.name)!.flags & 4).toBe(4);
    expect(new Set(deck.cards.map((card) => card.name)).size).toBe(deck.cards.length);
  });

  it("stays inside the commander's colour identity", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const deck = roll(3, seed);
      const identity = byName.get(deck.commander)!.identity;
      for (const card of named(deck)) for (const color of card.identity) expect(identity).toContain(color);
    }
  });

  it("uses Wastes as basics for a colourless commander", () => {
    const colourless = pool.filter((card) => !(card.flags & FLAG.commander) || card.name === "Colourless Commander");
    const deck = roll(3, 3, colourless);
    expect(deck.commander).toBe("Colourless Commander");
    expect(deck.cards.find((card) => card.name === "Wastes")?.count).toBeGreaterThan(20);
  });

  it("still reaches 99 when the pool runs short of a role", () => {
    const thin = pool.filter((card) => !/Removal|Draw/.test(card.name));
    expect(total(roll(2, 5, thin))).toBe(99);
  });

  it("leaves Game Changers, extra turns and land destruction out of brackets 1 and 2", () => {
    for (const target of [1, 2] as const) {
      for (let seed = 1; seed <= 10; seed++) {
        for (const card of named(roll(target, seed))) {
          expect(card.flags & 2).toBe(0);
          expect(card.roles & (32 | 64)).toBe(0);
        }
      }
    }
  });

  it("puts four to six Game Changers and no land destruction in a bracket 4 deck", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const cards = named(roll(4, seed));
      const gameChangers = cards.filter((card) => card.flags & FLAG.gameChanger).length;
      expect(gameChangers).toBeGreaterThanOrEqual(4);
      expect(gameChangers).toBeLessThanOrEqual(6);
      expect(cards.some((card) => card.roles & ROLE.landDenial)).toBe(false);
    }
  });

  it("rolls the same deck from the same seed", () => {
    expect(roll(3, 42)).toEqual(roll(3, 42));
    expect(roll(3, 42)).not.toEqual(roll(3, 43));
  });
});
