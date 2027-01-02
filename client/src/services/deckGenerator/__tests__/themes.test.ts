import { describe, expect, it } from "vitest";

import { buildDeck, pickCommander, seededRng } from "../build";
import { parsePool, THEME, type PoolCard } from "../pool";
import { parseThemePrompt } from "../themes";
import { fixturePool } from "./fixturePool";

const pool = fixturePool();
const byName = new Map(pool.map((card) => [card.name, card]));
const deckCards = (deck: { cards: { name: string }[] }) => deck.cards.map((card) => byName.get(card.name)).filter((card): card is PoolCard => !!card);

describe("parsePool", () => {
  it("reads the old seven-column pool with no themes, types or prices", () => {
    const [card] = parsePool({ v: 1, cards: [["A", 2, "B", 1, 0, 5, 0]] });
    expect(card).toMatchObject({ name: "A", themes: 0, subtypes: "", price: -1 });
  });

  it("reads the creature types and fetched colours beside the rows", () => {
    const rows = [["Krenko", 4, "R", 1, 0, 5, 1, 0, "goblin", 1], ["Arid Mesa", 0, "", 64, 0, 6, 0, 0, "", 1]];
    const [krenko, mesa] = parsePool({ v: 2, cards: rows, tribes: { Krenko: "goblin" }, fetches: { "Arid Mesa": "WR" } });
    expect(krenko).toMatchObject({ tribes: "goblin", fetches: "" });
    expect(mesa).toMatchObject({ tribes: "", fetches: "WR" });
  });

  it("reads the ten-column pool", () => {
    const [card] = parsePool({ v: 2, cards: [["A", 2, "G", 1, 0, 5, 1, THEME.tokens, "elf druid", 125]] });
    expect(card).toMatchObject({ themes: THEME.tokens, subtypes: "elf druid", price: 125 });
  });
});

describe("parseThemePrompt", () => {
  const types = new Set(["elf", "dragon", "wolf", "druid"]);

  it("maps words to EDHREC-style themes", () => {
    expect(parseThemePrompt("Lifegain and tokens!", types).themes).toBe(THEME.lifegain | THEME.tokens);
    expect(parseThemePrompt("Chaos", types).themes).toBe(THEME.chaos);
    expect(parseThemePrompt("aristocrats", types).themes).toBe(THEME.sacrifice);
  });

  it("finds creature types, plural or not", () => {
    expect(parseThemePrompt("Elves", types).subtypes).toEqual(["elf"]);
    expect(parseThemePrompt("dragons and wolves", types).subtypes).toEqual(["dragon", "wolf"]);
  });

  it("is empty for an empty or unknown prompt", () => {
    expect(parseThemePrompt("", types)).toEqual({ themes: 0, subtypes: [] });
    expect(parseThemePrompt("banana", types)).toEqual({ themes: 0, subtypes: [] });
  });
});

describe("themed generation", () => {
  const lifegain = { themes: THEME.lifegain, subtypes: [] };

  it("picks a commander that fits the theme", () => {
    for (const seed of [1, 2, 3]) {
      expect(pickCommander(pool, { theme: lifegain, style: "casual", target: 3 }, seededRng(seed))?.name).toBe("Lifegain Commander");
      expect(pickCommander(pool, { theme: { themes: 0, subtypes: ["elf"] }, style: "casual", target: 3 }, seededRng(seed))?.name).toBe("Elf Commander");
    }
  });

  it("fills the deck with themed cards", () => {
    const themed = buildDeck(pool, 3, seededRng(4), { theme: lifegain, commander: "Black Commander" });
    const plain = buildDeck(pool, 3, seededRng(4), { commander: "Black Commander" });
    const count = (deck: typeof themed) => deckCards(deck).filter((card) => card.themes & THEME.lifegain).length;
    expect(count(themed)).toBeGreaterThanOrEqual(15);
    expect(count(plain)).toBeLessThan(count(themed));
  });

  it("builds around the commander the player chose", () => {
    expect(buildDeck(pool, 3, seededRng(5), { commander: "Golgari Commander" }).commander).toBe("Golgari Commander");
    expect(() => buildDeck(pool, 3, seededRng(5), { commander: "Not A Commander" })).toThrow();
  });

  it("keeps a budget deck under the price cap", () => {
    const deck = buildDeck(pool, 3, seededRng(6), { style: "budget", commander: "Black Commander" });
    expect(deckCards(deck).every((card) => card.price <= 300)).toBe(true);
    expect(deck.cards.reduce((sum, card) => sum + card.count, 0)).toBe(99);
  });
});
