import { afterEach, describe, expect, it } from "vitest";

import { HUB_DECKS_KEY } from "../../constants/storage";
import { deleteHubDeck, loadHubDecks, mergeHubDecks, parseHubDecks, saveHubDeck, type SavedHubDeck } from "../hubDecks";

const deck = (id: string, overrides: Partial<SavedHubDeck> = {}): SavedHubDeck => ({
  id,
  game: "fab",
  name: id,
  deck: { heroId: "h", cards: [] },
  legal: true,
  favorite: false,
  origin: "built",
  updatedAt: 1,
  ...overrides,
});

afterEach(() => localStorage.removeItem(HUB_DECKS_KEY));

describe("hub decks", () => {
  it("keeps each game's decks apart, favorites first", () => {
    saveHubDeck(deck("a"), 10);
    saveHubDeck(deck("b", { favorite: true }), 5);
    saveHubDeck(deck("c", { game: "onepiece" }), 20);
    expect(loadHubDecks("fab").map((each) => each.id)).toEqual(["b", "a"]);
    expect(loadHubDecks("onepiece").map((each) => each.id)).toEqual(["c"]);
  });

  it("replaces a deck by id and deletes it", () => {
    saveHubDeck(deck("a", { name: "old" }), 1);
    saveHubDeck(deck("a", { name: "new" }), 2);
    expect(loadHubDecks("fab")).toHaveLength(1);
    expect(loadHubDecks("fab")[0]!.name).toBe("new");
    expect(deleteHubDeck("fab", "a")).toEqual([]);
  });

  it("drops malformed entries instead of failing", () => {
    expect(parseHubDecks(JSON.stringify([deck("a"), { id: "bad" }, deck("b", { game: "chess" as SavedHubDeck["game"] })]))).toHaveLength(1);
    expect(parseHubDecks("not json")).toEqual([]);
  });

  it("merges two devices, keeping the newer copy of a deck", () => {
    const local = JSON.stringify([deck("a", { name: "local", updatedAt: 5 }), deck("b")]);
    const cloud = JSON.stringify([deck("a", { name: "cloud", updatedAt: 9 }), deck("c")]);
    const merged = parseHubDecks(mergeHubDecks(local, cloud));
    expect(merged.map((each) => each.id).sort()).toEqual(["a", "b", "c"]);
    expect(merged.find((each) => each.id === "a")!.name).toBe("cloud");
    expect(mergeHubDecks(null, null)).toBeNull();
  });
});
