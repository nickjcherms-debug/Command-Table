import { describe, expect, it } from "vitest";

import {
  addCategory,
  cardMeta,
  choosePrinting,
  deleteCategory,
  EMPTY_ORGANIZER,
  isOrganizerEmpty,
  parseDeckOrganizer,
  primaryCategory,
  pruneOrganizer,
  renameOrganizerCards,
  setDefaultPrinting,
  setPrimaryCategory,
  updateCardMeta,
} from "../deckOrganizer";
import type { PrintingEntry } from "../scryfall";

function printing(set: string, released_at: string, games: string[] = ["paper"]): PrintingEntry {
  return {
    id: `${set}-id`, set, set_name: set.toUpperCase(), collector_number: "1", released_at,
    games, border_color: "black", frame_effects: [], full_art: false, faces: [],
  };
}

describe("parseDeckOrganizer", () => {
  it("returns the empty organizer for missing or malformed input", () => {
    expect(parseDeckOrganizer(undefined)).toBe(EMPTY_ORGANIZER);
    expect(parseDeckOrganizer("nope")).toBe(EMPTY_ORGANIZER);
    expect(parseDeckOrganizer([1, 2])).toBe(EMPTY_ORGANIZER);
  });

  it("keeps valid fields, drops invalid ones and dedupes categories case-insensitively", () => {
    const parsed = parseDeckOrganizer({
      categories: ["Ramp", " ramp ", "", 7, "Removal"],
      cards: {
        "Sol Ring": { categories: ["Ramp"], label: { color: "green", text: "  Have " }, owned: true, notes: "staple" },
        "Bad Label": { categories: [], label: { color: "pink", text: "x" } },
        Empty: { categories: [] },
      },
      defaultPrinting: { kind: "set", setCode: " CMM " },
    });
    expect(parsed.categories).toEqual(["Ramp", "Removal"]);
    expect(parsed.cards["Sol Ring"]).toEqual({
      categories: ["Ramp"], label: { color: "green", text: "Have" }, owned: true, notes: "staple",
    });
    expect(parsed.cards["Bad Label"]).toBeUndefined();
    expect(parsed.cards.Empty).toBeUndefined();
    expect(parsed.defaultPrinting).toEqual({ kind: "set", setCode: "cmm" });
  });

  it("appends categories a card uses that the deck list lacks", () => {
    const parsed = parseDeckOrganizer({ categories: ["Ramp"], cards: { Bolt: { categories: ["Removal"] } } });
    expect(parsed.categories).toEqual(["Ramp", "Removal"]);
  });

  it("rejects an unknown default printing policy", () => {
    expect(parseDeckOrganizer({ defaultPrinting: { kind: "cheapest" } }).defaultPrinting).toBeUndefined();
    expect(parseDeckOrganizer({ defaultPrinting: { kind: "set", setCode: "!!" } }).defaultPrinting).toBeUndefined();
  });
});

describe("card metadata updates", () => {
  it("sets a primary category, keeping the card's others after it", () => {
    let organizer = updateCardMeta(EMPTY_ORGANIZER, ["Bolt"], (meta) => ({ ...meta, categories: ["Burn", "Removal"] }));
    organizer = updateCardMeta(organizer, ["Bolt"], (meta) => setPrimaryCategory(meta, "removal"));
    expect(organizer.cards.Bolt.categories).toEqual(["removal", "Burn"]);
    expect(primaryCategory(organizer, "Bolt")).toBe("removal");
  });

  it("removes metadata that becomes empty", () => {
    const tagged = updateCardMeta(EMPTY_ORGANIZER, ["Bolt"], (meta) => ({ ...meta, owned: true }));
    const cleared = updateCardMeta(tagged, ["Bolt"], (meta) => ({ ...meta, owned: false }));
    expect(cleared.cards.Bolt).toBeUndefined();
    expect(cardMeta(cleared, "Bolt")).toEqual({ categories: [] });
  });

  it("adds deck categories once, case-insensitively", () => {
    const once = addCategory(EMPTY_ORGANIZER, "  Card   Draw ");
    expect(once.categories).toEqual(["Card Draw"]);
    expect(addCategory(once, "card draw")).toBe(once);
    expect(addCategory(once, "   ")).toBe(once);
  });

  it("deletes a category from the deck and from every card", () => {
    let organizer = updateCardMeta(EMPTY_ORGANIZER, ["Bolt", "Shock"], (meta) => ({ ...meta, categories: ["Removal"] }));
    organizer = updateCardMeta(organizer, ["Bolt"], (meta) => ({ ...meta, owned: true }));
    const deleted = deleteCategory(organizer, "removal");
    expect(deleted.categories).toEqual([]);
    expect(deleted.cards.Bolt).toEqual({ categories: [], owned: true });
    expect(deleted.cards.Shock).toBeUndefined();
  });

  it("prunes metadata for cards no longer in the deck", () => {
    const organizer = updateCardMeta(EMPTY_ORGANIZER, ["Bolt", "Shock"], (meta) => ({ ...meta, categories: ["Removal"] }));
    const pruned = pruneOrganizer(organizer, new Set(["Bolt"]));
    expect(Object.keys(pruned.cards)).toEqual(["Bolt"]);
    expect(pruned.categories).toEqual(["Removal"]);
    expect(pruneOrganizer(pruned, new Set(["Bolt"]))).toBe(pruned);
  });

  it("treats an organizer with only a default printing as non-empty", () => {
    expect(isOrganizerEmpty(EMPTY_ORGANIZER)).toBe(true);
    const withDefault = setDefaultPrinting(EMPTY_ORGANIZER, { kind: "newest" });
    expect(isOrganizerEmpty(withDefault)).toBe(false);
    expect(setDefaultPrinting(withDefault, undefined).defaultPrinting).toBeUndefined();
  });
});

describe("renameOrganizerCards", () => {
  it("moves metadata to canonical names, keeping metadata already under the canonical name", () => {
    let organizer = updateCardMeta(EMPTY_ORGANIZER, ["bolt"], (meta) => ({ ...meta, owned: true }));
    organizer = updateCardMeta(organizer, ["Shock", "shock"], (meta) => ({ ...meta, categories: ["Burn"] }));
    organizer = updateCardMeta(organizer, ["Shock"], (meta) => ({ ...meta, notes: "keep" }));
    const renamed = renameOrganizerCards(organizer, new Map([["bolt", "Lightning Bolt"], ["shock", "Shock"]]));
    expect(renamed.cards).toEqual({
      Shock: { categories: ["Burn"], notes: "keep" },
      "Lightning Bolt": { categories: [], owned: true },
    });
    expect(renameOrganizerCards(renamed, new Map([["bolt", "Lightning Bolt"]]))).toBe(renamed);
  });
});

describe("choosePrinting", () => {
  const printings = [
    printing("lea", "1993-08-05"),
    printing("mom", "2023-04-21"),
    printing("cmm", "2023-08-04"),
    printing("ydmu", "2024-01-01", ["arena"]),
  ];

  it("picks the newest or oldest paper printing", () => {
    expect(choosePrinting(printings, { kind: "newest" })?.set).toBe("cmm");
    expect(choosePrinting(printings, { kind: "oldest" })?.set).toBe("lea");
  });

  it("picks a printing from the named set, or none", () => {
    expect(choosePrinting(printings, { kind: "set", setCode: "mom" })?.set).toBe("mom");
    expect(choosePrinting(printings, { kind: "set", setCode: "ydmu" })).toBeUndefined();
    expect(choosePrinting([], { kind: "newest" })).toBeUndefined();
  });
});
