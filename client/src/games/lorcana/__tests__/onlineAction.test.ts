import { describe, expect, it } from "vitest";

import { parseOnlineAction } from "../onlineAction";

describe("Lorcana online actions", () => {
  it("accepts listed actions, mulligans and passes", () => {
    expect(parseOnlineAction({ index: 2, stateId: 5, extra: 1 })).toEqual({ index: 2, stateId: 5 });
    expect(parseOnlineAction({ alterHand: ["c1", "c2"], stateId: 5 })).toEqual({ alterHand: ["c1", "c2"], stateId: 5 });
    expect(parseOnlineAction({ alterHand: [], stateId: 5 })).toEqual({ alterHand: [], stateId: 5 });
    expect(parseOnlineAction({ pass: true })).toEqual({ pass: true });
  });

  it("refuses malformed mulligans", () => {
    for (const bad of [{ alterHand: ["c1"] }, { alterHand: [1], stateId: 5 }, { alterHand: "c1", stateId: 5 }, { alterHand: Array(8).fill("c"), stateId: 5 }]) {
      expect(parseOnlineAction(bad)).toBeNull();
    }
  });
});
