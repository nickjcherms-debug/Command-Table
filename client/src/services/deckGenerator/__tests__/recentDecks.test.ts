import { beforeEach, describe, expect, it } from "vitest";

import { addRecentDeck, clearRecentDecks, loadRecentDecks, RECENT_DECKS_KEY, RECENT_DECKS_LIMIT, removeRecentDeck } from "../recentDecks";

const entry = (commander: string, at: number) => ({
  at,
  prompt: "lifegain",
  style: "casual" as const,
  target: 3 as const,
  tier: 3 as const,
  deck: { commander, cards: [{ name: "Swamp", count: 99 }] },
});

describe("recent generated decks", () => {
  beforeEach(() => localStorage.clear());

  it("lists the newest first and keeps only the last fifteen", () => {
    for (let i = 0; i < RECENT_DECKS_LIMIT + 3; i++) addRecentDeck(entry(`Commander ${i}`, i));
    const recent = loadRecentDecks();
    expect(recent).toHaveLength(RECENT_DECKS_LIMIT);
    expect(recent[0].deck.commander).toBe(`Commander ${RECENT_DECKS_LIMIT + 2}`);
  });

  it("drops anything malformed instead of failing", () => {
    localStorage.setItem(RECENT_DECKS_KEY, JSON.stringify([entry("Kept", 1), { at: "x" }, null]));
    expect(loadRecentDecks().map((recent) => recent.deck.commander)).toEqual(["Kept"]);
    localStorage.setItem(RECENT_DECKS_KEY, "not json");
    expect(loadRecentDecks()).toEqual([]);
  });

  it("removes one generated deck, or all of them", () => {
    addRecentDeck(entry("First", 1));
    addRecentDeck(entry("Second", 2));
    expect(removeRecentDeck(1).map((recent) => recent.deck.commander)).toEqual(["Second"]);
    expect(loadRecentDecks().map((recent) => recent.deck.commander)).toEqual(["Second"]);
    expect(clearRecentDecks()).toEqual([]);
    expect(loadRecentDecks()).toEqual([]);
  });
});
