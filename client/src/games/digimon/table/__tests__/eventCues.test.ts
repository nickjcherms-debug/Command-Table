import { describe, expect, it } from "vitest";

import { eventCues } from "../eventCues";

describe("eventCues", () => {
  it("names the Digimon an event happened to", () => {
    expect(
      eventCues([
        { seq: 4, kind: "attackDeclared", seat: 0, attackerPermanentId: "perm-1", attackerCardId: "BT1-010", target: { kind: "player" } },
        { seq: 5, kind: "combatResolved", seat: 0, attackerPermanentId: "perm-1", deletedPermanentIds: ["perm-2", "perm-3"] },
      ]),
    ).toEqual([
      { id: 4, kind: "attack", seat: "0", cardId: "perm-1" },
      { id: 5, kind: "destroy", cardId: "perm-2" },
      { id: 5, kind: "destroy", cardId: "perm-3" },
    ]);
  });

  it("skips events without a number or a cue", () => {
    expect(eventCues([{ kind: "cardPlayed", seat: 0 }, { seq: 1, kind: "memoryChanged" }])).toEqual([]);
  });
});
