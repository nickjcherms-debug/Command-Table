import { describe, expect, it } from "vitest";

import { parseOnlineAction } from "../onlineAction";

describe("Lorcana online actions", () => {
  it("accepts listed actions, mulligans and passes", () => {
    expect(parseOnlineAction({ index: 2, stateId: 5, extra: 1 })).toEqual({ index: 2, stateId: 5 });
    expect(parseOnlineAction({ alterHand: ["c1", "c2"], stateId: 5 })).toEqual({ alterHand: ["c1", "c2"], stateId: 5 });
    expect(parseOnlineAction({ alterHand: [], stateId: 5 })).toEqual({ alterHand: [], stateId: 5 });
    expect(parseOnlineAction({ pass: true })).toEqual({ pass: true });
  });

  it("accepts answers to an effect and refuses malformed ones", () => {
    for (const answer of [{ picks: ["c1"] }, { places: [{ id: "h", cardIds: ["c1"] }] }, { decline: true }]) {
      expect(parseOnlineAction({ choose: "e1", answer, stateId: 5 })).toEqual({ choose: "e1", answer, stateId: 5 });
    }
    for (const answer of [undefined, null, {}, { picks: [1] }, { places: [{ id: "h" }] }, { places: [null] }, { picks: Array(201).fill("c") }]) {
      expect(parseOnlineAction({ choose: "e1", answer, stateId: 5 })).toBeNull();
    }
    expect(parseOnlineAction({ choose: 1, answer: { decline: true }, stateId: 5 })).toBeNull();
    expect(parseOnlineAction({ choose: "e1", answer: { decline: true } })).toBeNull();
  });

  it("refuses malformed mulligans", () => {
    for (const bad of [{ alterHand: ["c1"] }, { alterHand: [1], stateId: 5 }, { alterHand: "c1", stateId: 5 }, { alterHand: Array(8).fill("c"), stateId: 5 }]) {
      expect(parseOnlineAction(bad)).toBeNull();
    }
  });
});
