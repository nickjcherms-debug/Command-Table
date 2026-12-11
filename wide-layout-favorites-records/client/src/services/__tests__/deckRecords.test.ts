import { beforeEach, describe, expect, it } from "vitest";

import { RANDOM_DECK_SELECTION } from "../../constants/storage";
import {
  bindGameToNotedDeck,
  claimGameDeck,
  noteDeckLaunch,
  outcomeFor,
} from "../deckRecords";

describe("deck record bindings", () => {
  beforeEach(() => localStorage.clear());

  it("binds a new game to the noted deck and claims it exactly once", () => {
    noteDeckLaunch("Mono Red");
    bindGameToNotedDeck("game-1");

    expect(claimGameDeck("game-1")).toBe("Mono Red");
    expect(claimGameDeck("game-1")).toBeNull();
  });

  it("keeps a resumed game's original deck", () => {
    noteDeckLaunch("Mono Red");
    bindGameToNotedDeck("game-1");
    noteDeckLaunch("Azorius Fliers");
    bindGameToNotedDeck("game-1");

    expect(claimGameDeck("game-1")).toBe("Mono Red");
  });

  it("uses a note only once", () => {
    noteDeckLaunch("Mono Red");
    bindGameToNotedDeck("game-1");
    bindGameToNotedDeck("game-2");

    expect(claimGameDeck("game-2")).toBeNull();
  });

  it("ignores a stale note", () => {
    noteDeckLaunch("Mono Red");
    bindGameToNotedDeck("game-1", Date.now() + 11 * 60 * 1000);

    expect(claimGameDeck("game-1")).toBeNull();
  });

  it("does not bind a random or missing deck, and clears an earlier note", () => {
    noteDeckLaunch("Mono Red");
    noteDeckLaunch(RANDOM_DECK_SELECTION);
    bindGameToNotedDeck("game-1");
    noteDeckLaunch(null);
    bindGameToNotedDeck("game-2");

    expect(claimGameDeck("game-1")).toBeNull();
    expect(claimGameDeck("game-2")).toBeNull();
  });
});

describe("outcomeFor", () => {
  it("reads the engine winner against the local seat", () => {
    expect(outcomeFor(0, 0)).toBe("win");
    expect(outcomeFor(1, 0)).toBe("loss");
    expect(outcomeFor(null, 0)).toBe("draw");
  });
});
