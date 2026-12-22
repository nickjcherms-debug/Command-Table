import { beforeEach, describe, expect, it } from "vitest";

import { ACTIVE_DECK_KEY, getDeckMeta, listSavedDeckNames, STORAGE_KEY_PREFIX } from "../../../constants/storage";
import { discardRolledDeck, keepRolledDeck, rolledDeckAwaitingChoice, saveGeneratedDeck, saveRolledDeck } from "../rolledDecks";

const deck = { commander: "Black Commander", cards: [{ name: "Swamp", count: 99 }] };

describe("rolled decks", () => {
  beforeEach(() => localStorage.clear());

  it("saves under a Rolled name, marked as rolled, and numbers repeats", async () => {
    expect(await saveRolledDeck(deck)).toBe("Rolled · Black Commander");
    expect(await saveRolledDeck(deck)).toBe("Rolled · Black Commander 2");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY_PREFIX + "Rolled · Black Commander")!)).toEqual({
      main: deck.cards,
      sideboard: [],
      commander: ["Black Commander"],
    });
    expect(getDeckMeta("Rolled · Black Commander")?.rolled).toBe(true);
    expect(rolledDeckAwaitingChoice("Rolled · Black Commander")).toBe(true);
  });

  it("saves a generated deck as an ordinary deck named after its commander", async () => {
    expect(await saveGeneratedDeck(deck)).toBe("Black Commander");
    expect(await saveGeneratedDeck(deck)).toBe("Black Commander 2");
    expect(getDeckMeta("Black Commander")?.rolled).toBeUndefined();
    expect(rolledDeckAwaitingChoice("Black Commander")).toBe(false);
  });

  it("keeping clears the mark and leaves the deck saved", async () => {
    const name = await saveRolledDeck(deck);
    await keepRolledDeck(name);
    expect(getDeckMeta(name)?.rolled).toBeUndefined();
    expect(rolledDeckAwaitingChoice(name)).toBe(false);
    expect(listSavedDeckNames()).toContain(name);
  });

  it("discarding deletes the deck and the active pointer to it", async () => {
    const name = await saveRolledDeck(deck);
    localStorage.setItem(ACTIVE_DECK_KEY, name);
    await discardRolledDeck(name);
    expect(listSavedDeckNames()).not.toContain(name);
    expect(getDeckMeta(name)).toBeNull();
    expect(localStorage.getItem(ACTIVE_DECK_KEY)).toBeNull();
  });

  it("never discards a deck the player already kept", async () => {
    const name = await saveRolledDeck(deck);
    await keepRolledDeck(name);
    await discardRolledDeck(name);
    expect(listSavedDeckNames()).toContain(name);
  });
});
