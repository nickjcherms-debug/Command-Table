import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CardInfo, PlayerView, ProjectedCard, SeatView } from "../../engine/types";
import { OnePieceTable } from "../OnePieceTable";

const card = (instanceId: string, cardId: string, owner: ProjectedCard["owner"], zone: string, power: number | null = null): ProjectedCard => ({
  instanceId, cardId, name: cardId === "leader" ? "Monkey.D.Luffy" : "Sanji", owner, zone, rested: false, attachedDon: 0, lifeValue: null, power, cost: 2, attribute: [], hidden: false,
});
const hidden = (owner: ProjectedCard["owner"], zone: string): ProjectedCard => ({
  instanceId: null, cardId: null, name: null, owner, zone, rested: false, attachedDon: 0, lifeValue: null, power: null, cost: null, attribute: null, hidden: true,
});

const player = (seat: PlayerView["seat"], hand: ProjectedCard[]): PlayerView => ({
  seat, playerName: seat, leader: card(`${seat}-leader`, "leader", seat, "leader", 5000), handCount: hand.length, deckCount: 40, lifeCount: 5,
  trash: [], stage: null, characters: [null, null, null, null, null], hand, life: [hidden(seat, "life")], deckTop: null,
  activeDon: 3, restedDon: 1, donDeckCount: 6,
});

const cards: Record<string, CardInfo> = {
  leader: { id: "leader", name: "Monkey.D.Luffy", cardType: "leader", colors: ["red"], power: 5000, life: 5, traits: ["Straw Hat Crew"], attribute: [], text: "", setId: "ST01", rarity: "L", image: null, playable: true },
  sanji: { id: "sanji", name: "Sanji", cardType: "character", colors: ["red"], cost: 2, power: 4000, counter: 1000, traits: ["Straw Hat Crew"], attribute: [], text: "[Rush]", setId: "ST01", rarity: "C", image: null, playable: true },
};

const view = (overrides: Partial<SeatView> = {}): SeatView => ({
  seat: "south", stateId: 9, status: "active", turn: 3, phase: "main", activeSeat: "south", actor: "south", finishReason: null, ended: false,
  players: { south: player("south", [card("h1", "sanji", "south", "hand", 4000)]), north: player("north", [hidden("north", "hand"), hidden("north", "hand")]) },
  battle: null,
  actions: [
    { index: 0, type: "endTurn", label: "End turn" },
    { index: 1, type: "playCard", label: "Play Sanji", sourceId: "h1" },
    { index: 2, type: "declareAttack", label: "Attack with Monkey.D.Luffy", sourceId: "south-leader", targetId: "north-leader", targetName: "Monkey.D.Luffy" },
  ],
  prompt: null,
  log: [{ id: "l1", turn: 3, message: "Player 1 enters Main." }],
  ...overrides,
});

const renderTable = (seatView: SeatView, handlers: { onAct?: (i: number) => void; onAnswer?: (a: unknown) => void } = {}) =>
  render(
    <OnePieceTable
      view={seatView}
      names={{ south: "You", north: "AI" }}
      cards={cards}
      rejection={null}
      onAct={handlers.onAct ?? vi.fn()}
      onAnswer={handlers.onAnswer ?? vi.fn()}
      onConcede={vi.fn()}
    />,
  );

afterEach(cleanup);

describe("OnePieceTable", () => {
  it("never shows the other hand and lists the turn's flow move as a button", () => {
    const onAct = vi.fn();
    renderTable(view(), { onAct });
    const theirs = screen.getByRole("region", { name: "AI's side" });
    expect(within(theirs).queryByText("Sanji")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "End turn" }));
    expect(onAct).toHaveBeenCalledWith(0);
  });

  it("shows a picked card's moves, with each attack naming its target", () => {
    const onAct = vi.fn();
    renderTable(view(), { onAct });
    fireEvent.click(screen.getByRole("button", { name: /Monkey\.D\.Luffy, 5000 power, has actions/ }));
    fireEvent.click(screen.getByRole("button", { name: "Attack with Monkey.D.Luffy → Monkey.D.Luffy" }));
    expect(onAct).toHaveBeenCalledWith(2);
  });

  it("answers a card-picking question within the engine's limits, or passes", () => {
    const onAnswer = vi.fn();
    const prompt = {
      id: "p1", label: "Player 1 takes the Counter step.", details: "Use one Counter card, or pass.", choiceKind: "selectCards" as const,
      options: [{ id: "h1", label: "Sanji (+1000)", value: "h1", targetId: "h1", enabled: true }], minSelections: 0, maxSelections: 1,
    };
    renderTable(view({ actions: [], prompt }), { onAnswer });
    const question = screen.getByRole("region", { name: "The engine asks" });
    fireEvent.click(within(question).getByRole("button", { name: "Pass" }));
    expect(onAnswer).toHaveBeenLastCalledWith({ selectedIds: [] });
    fireEvent.click(within(question).getByRole("button", { name: /Sanji \(\+1000\)/ }));
    fireEvent.click(within(question).getByRole("button", { name: "Confirm (1)" }));
    expect(onAnswer).toHaveBeenLastCalledWith({ selectedIds: ["h1"] });
  });

  it("answers a yes/no question with the option the person picks", () => {
    const onAnswer = vi.fn();
    const prompt = {
      id: "p2", label: "Player 1 may activate Usopp's [Trigger].", details: "", choiceKind: "confirm" as const,
      options: [{ id: "activate", label: "Activate trigger", value: "activate" }, { id: "skip", label: "Skip trigger", value: "skip" }], minSelections: 0, maxSelections: 1,
    };
    renderTable(view({ actions: [], prompt }), { onAnswer });
    fireEvent.click(screen.getByRole("button", { name: "Skip trigger" }));
    expect(onAnswer).toHaveBeenCalledWith({ optionId: "skip" });
  });

  it("shows the battle's powers and the winner", () => {
    renderTable(
      view({
        actions: [],
        actor: undefined,
        ended: true,
        winner: "south",
        finishReason: "leaderDamage",
        battle: { attackerId: "south-leader", targetId: "north-leader", defendingSeat: "north", step: "counter", blockerId: null, counterTotal: 1000, attackPower: 6000, defensePower: 5000, result: "pending" },
      }),
    );
    expect(screen.getByRole("status").textContent).toBe("You won!");
    expect(screen.getByText("Counter step · +1000 Counter")).toBeTruthy();
  });
});
