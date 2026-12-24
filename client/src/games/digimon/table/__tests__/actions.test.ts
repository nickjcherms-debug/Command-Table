import { describe, expect, it } from "vitest";

import type { CardView, PermanentView, PlayerView, SeatView } from "../../engine/types";
import { canActInMain, handCardActions, memoryFor, permanentActions, seatToShow } from "../actions";

function permanent(overrides: Partial<PermanentView> & { permanentId: string; controllerSeat: 0 | 1 }): PermanentView {
  return {
    topCard: { instanceId: `${overrides.permanentId}-top`, cardId: "BT1-010", ownerSeat: overrides.controllerSeat, faceUp: true },
    stack: [],
    linked: [],
    currentDP: 3000,
    isSuspended: false,
    inBreeding: false,
    keywords: [],
    grantedKeywords: [],
    attackablePermanentIds: [],
    canAttackPlayer: false,
    ...overrides,
  };
}

function player(seat: 0 | 1, overrides: Partial<PlayerView> = {}): PlayerView {
  return {
    seat,
    deckCount: 40,
    eggDeckCount: 4,
    handCount: 0,
    securityCount: 5,
    battleArea: [],
    trash: [],
    hasMulliganed: true,
    lost: false,
    ...overrides,
  };
}

function view(overrides: Partial<SeatView> = {}): SeatView {
  return {
    phase: "Main",
    turnCount: 3,
    turnSeat: 0,
    memory: 3,
    players: [player(0), player(1)],
    gameOver: false,
    winnerSeat: -1,
    inputSeat: 0,
    ...overrides,
  };
}

const nameOf = (cardId?: string) => (cardId === "BT1-010" ? "Agumon" : "Gabumon");

describe("Digimon table actions", () => {
  it("offers hand actions only while this seat may act in its main phase", () => {
    const card: CardView = {
      instanceId: "h1",
      cardId: "BT1-020",
      ownerSeat: 0,
      faceUp: true,
      playableFromHand: true,
      projectedPlayCost: 4,
      digivolveRoutes: [{ permanentId: "p1", alternateRequirementIndex: -1, projectedCost: 2 }],
    };
    const base = view({ players: [player(0, { battleArea: [permanent({ permanentId: "p1", controllerSeat: 0 })] }), player(1)] });
    const actions = handCardActions(base, 0, card, nameOf);
    expect(actions.map((a) => a.intent)).toEqual([
      { type: "playCard", instanceId: "h1" },
      { type: "digivolve", permanentId: "p1", instanceId: "h1" },
    ]);
    expect(actions[1]!.label).toEqual({ key: "digivolve", cost: 2, onto: "Agumon" });

    expect(handCardActions({ ...base, inputSeat: null }, 0, card, nameOf)).toEqual([]);
    expect(handCardActions({ ...base, turnSeat: 1, inputSeat: 1 }, 0, card, nameOf)).toEqual([]);
    expect(handCardActions({ ...base, combatWindow: { kind: "block", seat: 0, attackerPermanentId: "x", permanentId: "", eligiblePermanentIds: [], mustBlock: false } }, 0, card, nameOf)).toEqual([]);
  });

  it("distinguishes equal-cost routes and same-name targets without changing the intent", () => {
    const battleArea = ["a", "b"].map((permanentId) => permanent({ permanentId, controllerSeat: 0 }));
    const state = view({ players: [player(0, { battleArea }), player(1)] });
    const normal = { permanentId: "a", alternateRequirementIndex: -1, projectedCost: 2 };
    const choices = handCardActions(state, 0, {
      instanceId: "h2", cardId: "BT1-030", ownerSeat: 0, faceUp: true,
      digivolveRoutes: [normal, { ...normal, alternateRequirementIndex: 0 }, { ...normal, permanentId: "b" }, normal],
    }, nameOf);
    expect(choices.map((choice) => choice.label)).toEqual([
      { key: "digivolve", cost: 2, onto: "Agumon · #1 · Standard" },
      { key: "digivolve", cost: 2, onto: "Agumon · #1 · Alt 1" },
      { key: "digivolve", cost: 2, onto: "Agumon · #2" },
    ]);
    expect(choices[1]!.intent).toMatchObject({ permanentId: "a", useAlternateCost: true, alternateRequirementIndex: 0 });
  });

  it("sends an alternate digivolve with its requirement index", () => {
    const card: CardView = {
      instanceId: "h2",
      cardId: "BT1-030",
      ownerSeat: 0,
      faceUp: true,
      digivolveRoutes: [{ permanentId: "p1", alternateRequirementIndex: 1, projectedCost: 0 }],
    };
    expect(handCardActions(view(), 0, card, nameOf)[0]!.intent).toEqual({
      type: "digivolve",
      permanentId: "p1",
      instanceId: "h2",
      useAlternateCost: true,
      alternateRequirementIndex: 1,
    });
  });

  it("offers the attacks and effects the engine projected for a permanent", () => {
    const mine = permanent({
      permanentId: "p1",
      controllerSeat: 0,
      canAttackPlayer: true,
      attackablePermanentIds: ["q1"],
      activatableEffectsJson: JSON.stringify([{ instanceId: "p1-top", effectKey: "main", description: "Gain 1 memory" }]),
    });
    const theirs = permanent({ permanentId: "q1", controllerSeat: 1, isSuspended: true, topCard: { instanceId: "q1-top", cardId: "BT1-031", ownerSeat: 1, faceUp: true } });
    const state = view({ players: [player(0, { battleArea: [mine] }), player(1, { battleArea: [theirs] })] });
    expect(permanentActions(state, 0, mine, nameOf).map((a) => a.label)).toEqual([
      { key: "attackPlayer" },
      { key: "attackDigimon", target: "Gabumon" },
      { key: "effect", description: "Gain 1 memory" },
    ]);
    expect(permanentActions(state, 0, theirs, nameOf)).toEqual([]);
  });

  it("moves a raised Digimon out only during this seat's breeding phase", () => {
    const raised = permanent({ permanentId: "b1", controllerSeat: 0, inBreeding: true });
    expect(permanentActions(view({ phase: "Breeding" }), 0, raised, nameOf)[0]!.intent).toEqual({ type: "moveFromBreeding", permanentId: "b1" });
    expect(permanentActions(view({ phase: "Main" }), 0, raised, nameOf)).toEqual([]);
  });

  it("reads memory from the viewer's side of the gauge", () => {
    expect(memoryFor(view({ turnSeat: 0, memory: 3 }), 0)).toBe(3);
    expect(memoryFor(view({ turnSeat: 0, memory: 3 }), 1)).toBe(-3);
    expect(canActInMain(view({ gameOver: true }), 0)).toBe(false);
  });

  it("shows a same-device table to whoever the engine waits on", () => {
    expect(seatToShow(view({ turnSeat: 0, inputSeat: 1 }), [0, 1], 0)).toBe(1);
    expect(seatToShow(view({ turnSeat: 1, inputSeat: null }), [0, 1], 0)).toBe(1);
    expect(seatToShow(view({ turnSeat: 1, inputSeat: 1 }), [0], 0)).toBe(0);
  });
});
