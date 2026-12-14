import { describe, expect, it } from "vitest";

import { boardSectionFor, boardSectionOrder, classifyByColor, classifyByType, deckCardSelectionKey, groupAccent, groupRank } from "../deckGrouping";
import { EMPTY_ORGANIZER, updateCardMeta } from "../../../services/deckOrganizer";
import type { ScryfallCard } from "../../../services/scryfall";

function makeCard(typeLine: string, colorIdentity: string[] = []): ScryfallCard {
  return {
    id: typeLine.toLowerCase(),
    name: typeLine,
    mana_cost: "",
    cmc: 0,
    type_line: typeLine,
    color_identity: colorIdentity,
    legalities: {},
  };
}

describe("classifyByType", () => {
  it("uses land-before-creature precedence for multi-type lines", () => {
    expect(classifyByType(makeCard("Land Creature — Dryad Arbor"))).toBe("Lands");
    expect(classifyByType(makeCard("Artifact Land"))).toBe("Lands");
  });

  it("classifies an artifact creature as a creature (creature precedence)", () => {
    expect(classifyByType(makeCard("Artifact Creature — Construct"))).toBe("Creatures");
  });

  it("classifies the remaining card types", () => {
    expect(classifyByType(makeCard("Planeswalker — Jace"))).toBe("Planeswalkers");
    expect(classifyByType(makeCard("Instant"))).toBe("Instants");
    expect(classifyByType(makeCard("Sorcery"))).toBe("Sorceries");
    expect(classifyByType(makeCard("Artifact — Equipment"))).toBe("Artifacts");
    expect(classifyByType(makeCard("Enchantment — Aura"))).toBe("Enchantments");
    expect(classifyByType(makeCard("Battle — Siege"))).toBe("Battles");
  });

  it("falls back to Other for unknown types and undefined cards", () => {
    expect(classifyByType(makeCard("Conspiracy"))).toBe("Other");
    expect(classifyByType(undefined)).toBe("Other");
  });
});

describe("classifyByColor", () => {
  it("maps a single color identity to its color name", () => {
    expect(classifyByColor(makeCard("Creature", ["W"]))).toBe("White");
    expect(classifyByColor(makeCard("Creature", ["U"]))).toBe("Blue");
    expect(classifyByColor(makeCard("Creature", ["B"]))).toBe("Black");
    expect(classifyByColor(makeCard("Creature", ["R"]))).toBe("Red");
    expect(classifyByColor(makeCard("Creature", ["G"]))).toBe("Green");
  });

  it("treats 2+ colors as Multicolor", () => {
    expect(classifyByColor(makeCard("Creature", ["W", "U"]))).toBe("Multicolor");
  });

  it("treats an empty identity as Colorless", () => {
    expect(classifyByColor(makeCard("Artifact", []))).toBe("Colorless");
  });

  it("classifies lands as Lands regardless of color identity", () => {
    expect(classifyByColor(makeCard("Land", ["G"]))).toBe("Lands");
    expect(classifyByColor(makeCard("Basic Land — Forest", []))).toBe("Lands");
  });

  it("treats an undefined card as Colorless", () => {
    expect(classifyByColor(undefined)).toBe("Colorless");
  });
});

describe("groupRank", () => {
  it("orders type groups with Creatures before Lands before Other", () => {
    const creature = makeCard("Creature");
    const land = makeCard("Basic Land — Plains");
    const other = makeCard("Conspiracy");
    expect(groupRank("type", creature)).toBeLessThan(groupRank("type", land));
    expect(groupRank("type", land)).toBeLessThan(groupRank("type", other));
  });

  it("orders color groups with White before Lands", () => {
    const white = makeCard("Creature", ["W"]);
    const land = makeCard("Land", ["W"]);
    expect(groupRank("color", white)).toBeLessThan(groupRank("color", land));
  });
});

describe("groupAccent", () => {
  it("resolves a raw group key (list view) to its accent", () => {
    expect(groupAccent("White").bar).toBe("bg-amber-200");
    expect(groupAccent("Creatures").text).toBe("text-emerald-300");
  });

  it("resolves a prefixed title sub-path (stack view) by stripping the prefix", () => {
    expect(groupAccent("colorGroup.White")).toEqual(groupAccent("White"));
    expect(groupAccent("group.Lands")).toEqual(groupAccent("Lands"));
  });

  it("falls back to a neutral accent for sideboard/maybeboard and unknown keys", () => {
    const neutral = groupAccent("sideboardGroup");
    expect(neutral.bar).toBe("bg-white/15");
    expect(groupAccent("maybeboardGroup")).toEqual(neutral);
    expect(groupAccent("")).toEqual(neutral);
  });
});

describe("board sections", () => {
  const label = (group: string) => `label:${group}`;
  const organizer = updateCardMeta(
    { categories: ["Ramp", "Removal"], cards: {} },
    ["Sol Ring"],
    (meta) => ({ ...meta, categories: ["Ramp"] }),
  );

  it("puts a categorized card in its primary category in category mode", () => {
    const section = boardSectionFor("category", makeCard("Artifact"), "Sol Ring", organizer, label);
    expect(section).toMatchObject({ key: "category:ramp", label: "Ramp", category: "Ramp", rank: 0 });
  });

  it("falls back to the type group, after every category, for an uncategorized card", () => {
    const section = boardSectionFor("category", makeCard("Creature — Elf"), "Llanowar Elves", organizer, label);
    expect(section).toMatchObject({ key: "group.Creatures", label: "label:group.Creatures" });
    expect(section.category).toBeUndefined();
    expect(section.rank).toBe(organizer.categories.length + groupRank("type", makeCard("Creature")));
  });

  it("ignores categories in type and color modes", () => {
    expect(boardSectionFor("type", makeCard("Artifact"), "Sol Ring", organizer, label).key).toBe("group.Artifacts");
    expect(boardSectionFor("color", makeCard("Artifact"), "Sol Ring", organizer, label).key).toBe("colorGroup.Colorless");
  });

  it("orders the deck's categories before the type groups", () => {
    const order = boardSectionOrder("category", organizer, label).map((section) => section.key);
    expect(order.slice(0, 3)).toEqual(["category:ramp", "category:removal", "group.Creatures"]);
    expect(boardSectionOrder("type", EMPTY_ORGANIZER, label)[0].key).toBe("group.Creatures");
  });

  it("keys a multi-select by section and card name", () => {
    expect(deckCardSelectionKey("main", { name: "Sol Ring" })).toBe("main:Sol Ring");
  });
});
