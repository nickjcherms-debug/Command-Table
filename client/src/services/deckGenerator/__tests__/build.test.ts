import { describe, expect, it } from "vitest";

import { buildDeck, landsFor, seededRng, summarizeDeck, UnknownCommanderError, type RolledDeck, type TargetBracket } from "../build";
import { FLAG, ROLE, THEME, TYPE, type PoolCard } from "../pool";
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

  it("plays more lands in a costlier deck, within 33 to 40", () => {
    const spells = (cmc: number, roles = 0) => Array.from({ length: 60 }, () => ({ ...pool[0]!, cmc, roles }));
    expect(landsFor(spells(2.5))).toBe(39);
    expect(landsFor(spells(1))).toBe(35);
    expect(landsFor(spells(6))).toBe(40);
    expect(landsFor(spells(2, ROLE.ramp))).toBe(33);
    for (let seed = 1; seed <= 10; seed++) {
      const cards = roll(3, seed).cards.flatMap(({ name, count }) => Array.from({ length: count }, () => byName.get(name)!));
      const nonlands = cards.filter((card) => !(card.types & TYPE.land));
      expect(cards.length - nonlands.length).toBe(landsFor(nonlands));
    }
  });

  it("holds the expensive cards down and fills each job", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const spells = named(roll(3, seed)).filter((card) => !(card.types & TYPE.land));
      expect(spells.filter((card) => card.cmc >= 6).length).toBeLessThanOrEqual(5);
      for (const [role, least] of [[ROLE.ramp, 10], [ROLE.draw, 10], [ROLE.removal, 9], [ROLE.wipe, 3]] as const) {
        expect(spells.filter((card) => card.roles & role).length).toBeGreaterThanOrEqual(least);
      }
    }
  });

  it("plays the staples it can", () => {
    const staples = ["Sol Ring", "Arcane Signet", "Command Tower"].map((name, i) => ({ ...pool[0]!, name, identity: "", flags: 0, rank: 1, types: i === 2 ? TYPE.land : 2, roles: i === 2 ? 0 : ROLE.ramp }));
    const names = (commander: string) => buildDeck([...pool, ...staples], 3, seededRng(1), { commander }).cards.map((card) => card.name);
    expect(names("Golgari Commander")).toEqual(expect.arrayContaining(["Sol Ring", "Arcane Signet", "Command Tower"]));
    expect(names("Black Commander")).toEqual(expect.arrayContaining(["Sol Ring", "Arcane Signet"]));
  });

  it("follows the creature types its commander names when no theme is asked for", () => {
    const elfball = pool.map((card) => (card.name === "Elf Commander" ? { ...card, tribes: "elf", themes: THEME.lifegain } : card));
    const elves = (cards: PoolCard[]) => named(buildDeck(cards, 3, seededRng(2), { commander: "Elf Commander" })).filter((card) => card.subtypes.includes("elf")).length;
    expect(elves(elfball)).toBeGreaterThanOrEqual(15);
    expect(elves(pool)).toBeLessThan(elves(elfball));
  });

  it("gives the colour more cards need more basics", () => {
    const mostlyGreen = pool.filter((card) => !/^B (Creature|Ramp|Draw|Removal|Lifegain|Pricey)/.test(card.name));
    const deck = buildDeck(mostlyGreen, 3, seededRng(3), { commander: "Golgari Commander" });
    const basics = (name: string) => deck.cards.find((card) => card.name === name)?.count ?? 0;
    expect(basics("Forest")).toBeGreaterThan(basics("Swamp"));
    expect(basics("Swamp")).toBeGreaterThan(0);
  });

  it("leaves out fetch lands that can't find the deck's basics", () => {
    const land = (name: string, fetches: string): PoolCard => ({ ...pool[0]!, name, identity: "", flags: 0, types: TYPE.land, fetches });
    const only = [...pool.filter((card) => !/Utility Land/.test(card.name)), land("Misty Rainforest", "UG"), land("Verdant Catacombs", "BG"), land("Evolving Wilds", "")];
    const names = (commander: string) => buildDeck(only, 3, seededRng(4), { commander }).cards.map((card) => card.name);
    expect(names("Black Commander")).not.toContain("Misty Rainforest");
    expect(names("Black Commander")).toEqual(expect.arrayContaining(["Verdant Catacombs", "Evolving Wilds"]));
    expect(names("Golgari Commander")).not.toContain("Misty Rainforest");
  });

  it("finds the commander whatever its capitals, and says when there is none", () => {
    expect(buildDeck(pool, 3, seededRng(1), { commander: "golgari commander" }).commander).toBe("Golgari Commander");
    expect(() => buildDeck(pool, 3, seededRng(1), { commander: "Nobody" })).toThrow(UnknownCommanderError);
  });

  it("sums up a deck", () => {
    const deck = { commander: "Black Commander", cards: [{ name: "B Creature 0", count: 1 }, { name: "B Ramp 0", count: 1 }, { name: "Swamp", count: 97 }] };
    const cost = (byName.get("B Creature 0")!.cmc + byName.get("B Ramp 0")!.cmc) / 2;
    expect(summarizeDeck(deck, pool)).toEqual({ lands: 97, creatures: 1, ramp: 1, draw: 0, removal: 0, averageCost: cost, price: 150 });
  });

  it("rolls the same deck from the same seed", () => {
    expect(roll(3, 42)).toEqual(roll(3, 42));
    expect(roll(3, 42)).not.toEqual(roll(3, 43));
  });
});
