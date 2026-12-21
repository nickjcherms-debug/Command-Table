import { describe, expect, it, vi } from "vitest";

const META: Record<string, { addedAt: number; lastPlayedAt?: number } | null> = {
  Old: { addedAt: 1 },
  Played: { addedAt: 2, lastPlayedAt: 50 },
  New: { addedAt: 40 },
  NoMeta: null,
  "Starter Elves": { addedAt: 99 },
  Newest: { addedAt: 60 },
};

vi.mock("../../services/feedService", () => ({
  getDeckFeedOrigin: (name: string) => (name === "Starter Elves" ? "starter-feed" : null),
}));

vi.mock("../../constants/storage", () => ({
  listSavedDeckNames: () => Object.keys(META),
  getDeckMeta: (name: string) => META[name] ?? null,
}));

const { newestDecks } = await import("../hubDecks");

describe("newestDecks", () => {
  it("orders by last played, else added, and caps the list", () => {
    expect(newestDecks(3)).toEqual([
      { name: "Newest", at: 60 },
      { name: "Played", at: 50 },
      { name: "New", at: 40 },
    ]);
  });

  it("leaves out starter and feed decks, which are not the member's own", () => {
    expect(newestDecks(10).map((deck) => deck.name)).not.toContain("Starter Elves");
  });

  it("puts decks without metadata last", () => {
    expect(newestDecks(10).at(-1)).toEqual({ name: "NoMeta", at: 0 });
  });
});
