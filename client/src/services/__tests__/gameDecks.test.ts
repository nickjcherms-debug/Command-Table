import { beforeEach, describe, expect, it } from "vitest";

import { deleteGameDeck, loadGameDecks, mergeGameDecks, parseGameDecks, saveGameDeck } from "../gameDecks";

const deck = (id: string, updatedAt: number, game = "swu") => ({ id, game, name: id, text: "{}", legal: true, updatedAt });

describe("gameDecks", () => {
  beforeEach(() => localStorage.clear());

  it("keeps each game's decks apart, newest first, and deletes by id", () => {
    saveGameDeck({ id: "a", game: "swu", name: "A", text: "{}", legal: true }, 1);
    saveGameDeck({ id: "b", game: "swu", name: "B", text: "{}", legal: false }, 2);
    saveGameDeck({ id: "c", game: "lorcana", name: "C", text: "60 x", legal: true }, 3);
    expect(loadGameDecks("swu").map((d) => d.id)).toEqual(["b", "a"]);
    expect(deleteGameDeck("swu", "b").map((d) => d.id)).toEqual(["a"]);
    expect(loadGameDecks("lorcana")).toHaveLength(1);
  });

  it("never lets one game's portal overwrite or delete another game's deck", () => {
    saveGameDeck({ id: "same", game: "lorcana", name: "Lorcana deck", text: "60 x", legal: true }, 1);
    saveGameDeck({ id: "same", game: "swu", name: "SWU deck", text: "{}", legal: true }, 2);
    expect(loadGameDecks("lorcana").map((d) => d.name)).toEqual(["Lorcana deck"]);
    expect(deleteGameDeck("swu", "same")).toEqual([]);
    expect(loadGameDecks("lorcana").map((d) => d.name)).toEqual(["Lorcana deck"]);
  });

  it("drops malformed entries instead of failing", () => {
    expect(parseGameDecks("not json")).toEqual([]);
    expect(parseGameDecks(JSON.stringify([deck("a", 1), { id: 3 }]))).toHaveLength(1);
  });

  it("merges two devices, keeping the newer copy of a shared deck", () => {
    const merged = parseGameDecks(
      mergeGameDecks(JSON.stringify([deck("a", 5), deck("b", 1)]), JSON.stringify([deck("a", 2), deck("c", 1)])),
    );
    expect(merged.map((d) => `${d.id}:${d.updatedAt}`).sort()).toEqual(["a:5", "b:1", "c:1"]);
  });

  it("keeps two games' decks that share an id when merging devices", () => {
    const merged = parseGameDecks(mergeGameDecks(JSON.stringify([deck("a", 5, "swu")]), JSON.stringify([deck("a", 9, "lorcana")])));
    expect(merged.map((d) => d.game).sort()).toEqual(["lorcana", "swu"]);
  });
});
