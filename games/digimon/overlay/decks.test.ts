import { describe, expect, it } from "vitest";

import { prebuiltDecks } from "./catalog.js";
import { checkDeck, deckSection, exportDeckList, importDeckList, searchCards } from "./decks.js";

const starter = () => {
  const deck = prebuiltDecks().find((candidate) => candidate.category === "official-recipe")!;
  return { mainDeck: [...deck.mainDeck], eggDeck: [...deck.eggDeck] };
};

describe("searchCards", () => {
  it("finds a card by number and by name, with images", () => {
    const byNumber = searchCards({ text: "BT1-010" });
    expect(byNumber.cards.map((card) => card.cardId)).toContain("BT1-010");
    const name = byNumber.cards.find((card) => card.cardId === "BT1-010")!.name;
    expect(searchCards({ text: name.toLowerCase() }).cards.some((card) => card.cardId === "BT1-010")).toBe(true);
    expect(byNumber.cards[0]!.imageUrls.length).toBeGreaterThan(0);
  });

  it("combines filters and pages through results", () => {
    const eggs = searchCards({ kinds: ["DigiEgg"], limit: 500 });
    expect(eggs.total).toBeGreaterThan(10);
    expect(eggs.cards.every((card) => card.kinds.includes("DigiEgg"))).toBe(true);

    const redLevel3 = searchCards({ colors: ["Red"], levels: [3], set: "BT1", limit: 200 });
    expect(redLevel3.total).toBeGreaterThan(0);
    expect(redLevel3.cards.every((card) => card.colors.includes("Red") && card.level === 3 && card.cardId.startsWith("BT1-"))).toBe(true);

    const first = searchCards({ limit: 10 });
    const second = searchCards({ limit: 10, offset: 10 });
    expect(first.total).toBe(second.total);
    expect(first.cards[9]!.cardId).not.toBe(second.cards[0]!.cardId);
  });

  it("never offers tokens", () => {
    expect(searchCards({ text: "token", limit: 200 }).cards.every((card) => !card.cardId.toLowerCase().includes("token"))).toBe(true);
  });
});

describe("checkDeck", () => {
  it("accepts an official starter recipe", () => {
    const check = checkDeck(starter());
    expect(check).toMatchObject({ ok: true, mainCount: 50 });
    expect(check.eggCount).toBeLessThanOrEqual(5);
  });

  it("rejects a short deck, too many copies and eggs in the main deck, with Aegis's reason", () => {
    const deck = starter();
    expect(checkDeck({ ...deck, mainDeck: deck.mainDeck.slice(1) })).toMatchObject({ ok: false, mainCount: 49 });

    const fiveOfOne = { ...deck, mainDeck: [...deck.mainDeck.slice(5), ...Array(5).fill(deck.mainDeck[0])] };
    const tooMany = checkDeck(fiveOfOne);
    expect(tooMany.ok).toBe(false);
    expect(tooMany.reason).toBeTruthy();
    expect(tooMany.copyLimits[deck.mainDeck[0]!]).toBe(4);

    if (deck.eggDeck.length) expect(checkDeck({ mainDeck: [...deck.mainDeck.slice(1), deck.eggDeck[0]!], eggDeck: deck.eggDeck }).ok).toBe(false);
  });
});

describe("deck lists", () => {
  it("sorts cards into the right section", () => {
    const deck = starter();
    if (deck.eggDeck.length) expect(deckSection(deck.eggDeck[0]!)).toBe("eggDeck");
    expect(deckSection(deck.mainDeck[0]!)).toBe("mainDeck");
    expect(deckSection("NOPE-999")).toBeNull();
  });

  it("round-trips a deck through the text format", () => {
    const deck = starter();
    const text = exportDeckList({ name: "Starter", ...deck });
    expect(text.split("\n")[0]).toBe("// Starter");
    const back = importDeckList(text);
    expect([...back.mainDeck].sort()).toEqual([...deck.mainDeck].sort());
    expect([...back.eggDeck].sort()).toEqual([...deck.eggDeck].sort());
    expect(back.skipped).toBe(0);
  });

  it("reads Tabletop Simulator codes and Untap lines, counting unknown and over-limit cards", () => {
    expect(importDeckList('["Exported from digimonmeta.com","BT1-010","BT1-010"]').mainDeck).toEqual(["BT1-010", "BT1-010"]);
    const untap = importDeckList("4 Agumon (DCG) (BT1-010)\n1 Nothing (ZZ9-999)");
    expect(untap.mainDeck).toHaveLength(4);
    expect(untap.skipped).toBe(1);
    expect(importDeckList("6 BT1-010").trimmed).toBe(2);
    const padded = importDeckList("x2 st01-01"); // ST1-01 is a Digi-Egg: egg deck, number normalized
    expect(padded.eggDeck).toEqual(["ST1-01", "ST1-01"]);
  });
});
