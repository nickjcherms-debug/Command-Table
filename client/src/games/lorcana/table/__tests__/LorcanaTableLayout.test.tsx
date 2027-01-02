import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePreferencesStore } from "../../../../stores/preferencesStore";
import type { PlayerView, SeatView } from "../../engine/types";
import { LorcanaTable } from "../LorcanaTable";

const player = (seat: PlayerView["seat"], lore: number, hand: PlayerView["hand"] = []): PlayerView => ({
  seat, lore, loreToWin: 20, inkAvailable: 2, inkTotal: 4, deckCount: 40, handCount: hand.length, hand, play: [], inkwell: [], discard: [],
});
const card = { id: "c1", definitionId: "d1", exerted: false, drying: false, damage: 0, keywords: [], cardsUnder: 0 };
const view: SeatView = {
  seat: "player_one", stateId: 1, turn: 3, turnSeat: "player_one", actor: "player_one", canPassTurn: true, pendingSourceIds: [], log: [], cues: [], choices: [],
  players: { player_one: player("player_one", 14, [card]), player_two: player("player_two", 11) },
  actions: [{ index: 0, family: "putCardIntoInkwell", cardId: "c1", targetIds: [], paymentCardIds: [] }],
};
const cards = { d1: { id: "d1", name: "Field Mouse", cardType: "character", inkType: ["amber"], cost: 1, inkable: true } };

const renderTable = (onAct = vi.fn()) =>
  render(<LorcanaTable view={view} names={{ player_one: "You", player_two: "Morwen" }} cards={cards} rejection={null} onAct={onAct} onAlterHand={vi.fn()} onChoose={vi.fn()} onPass={vi.fn()} onConcede={vi.fn()} />);

beforeEach(() => act(() => usePreferencesStore.getState().setHubTableLayout("arcana")));
afterEach(cleanup);

describe("Lorcana table layouts", () => {
  it("shows the Inkwell Dock by default and inks the picked card from the dock", () => {
    const onAct = vi.fn();
    renderTable(onAct);
    expect(screen.getByTestId("lorcana-arcana")).toBeTruthy();
    expect(screen.getByLabelText("You: 14 of 20 lore")).toBeTruthy();
    expect(screen.getByLabelText("Morwen: 11 of 20 lore")).toBeTruthy();
    expect(screen.getByText("Pick a highlighted card in your hand to ink it")).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Field Mouse" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Put Field Mouse into your inkwell" }));
    expect(onAct).toHaveBeenCalledWith(0);
  });

  it("switches to the original table and back", () => {
    renderTable();
    fireEvent.click(screen.getByRole("button", { name: "Classic table" }));
    expect(screen.queryByTestId("lorcana-arcana")).toBeNull();
    expect(usePreferencesStore.getState().hubTableLayout).toBe("classic");
    fireEvent.click(screen.getByRole("button", { name: "Arcana table" }));
    expect(screen.getByTestId("lorcana-arcana")).toBeTruthy();
  });

  it.each(["arcana", "classic"] as const)("puts back any cards the player picks at the mulligan (%s)", (layout) => {
    act(() => usePreferencesStore.getState().setHubTableLayout(layout));
    const onAlterHand = vi.fn();
    const hand = ["c1", "c2", "c3"].map((id, i) => ({ ...card, id, definitionId: `m${i}` }));
    const info = Object.fromEntries(["Ariel", "Stitch", "Moana"].map((name, i) => [`m${i}`, { ...cards.d1, id: `m${i}`, name }]));
    const mulliganView: SeatView = {
      ...view, turn: 0, canPassTurn: false,
      players: { ...view.players, player_one: player("player_one", 0, hand) },
      actions: [[], ["c1", "c2", "c3"]].map((mulliganIds, index) => ({ index, family: "alterHand", mulliganIds, targetIds: [], paymentCardIds: [] })),
    };
    render(<LorcanaTable view={mulliganView} names={{ player_one: "You", player_two: "Morwen" }} cards={info} rejection={null} onAct={vi.fn()} onAlterHand={onAlterHand} onChoose={vi.fn()} onPass={vi.fn()} onConcede={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Keep this hand" })).toBeTruthy();

    for (const name of ["Ariel", "Stitch", "Moana", "Stitch"]) fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.click(screen.getByRole("button", { name: "Put back 2 and draw 2" }));
    expect(onAlterHand).toHaveBeenCalledWith(["c1", "c3"]);
  });
});
