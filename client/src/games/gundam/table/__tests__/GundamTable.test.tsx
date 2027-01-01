import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CardInfo, CardView, PlayerView, SeatView } from "../../engine/types";
import { GundamTable } from "../GundamTable";

const card = (id: string, cardId: string, extra: Partial<CardView> = {}): CardView => ({ id, cardId, exhausted: false, damage: 0, keywords: [], ...extra });

const player = (seat: PlayerView["seat"], shields: number, hand: CardView[], battlefield: CardView[] = []): PlayerView => ({
  seat, handCount: hand.length, deckCount: 40, resourceDeckCount: 7, trashCount: 0, shieldCount: shields, resourceCount: 3,
  hand, battlefield, base: [], resources: [],
});

const cards: Record<string, CardInfo> = {
  rx: { id: "rx", name: "Gundam", type: "unit", text: "Repair 1.", level: 4, cost: 3, ap: 3, hp: 4, traits: [], set: "ST01", image: null, legality: "legal", scripted: true },
  zaku: { id: "zaku", name: "Zaku II", type: "unit", text: "", level: 2, cost: 1, ap: 2, hp: 2, traits: [], set: "ST03", image: null, legality: "legal", scripted: true },
};

const view = (overrides: Partial<SeatView> = {}): SeatView => ({
  seat: "player_one", stateId: 9, log: [], cues: [], turn: 3, phase: "main", step: "", activeSeat: "player_one", turnSeat: "player_one", actor: "player_one",
  ended: false, endReason: null, combat: null, prompt: null,
  players: {
    player_one: player("player_one", 6, [card("h1", "rx")]),
    player_two: player("player_two", 4, [], [card("z1", "zaku", { ap: 2, hp: 2, exhausted: true })]),
  },
  known: { h1: "rx", z1: "zaku" },
  actions: [
    { index: 0, kind: "deployUnit", cardIds: ["h1"] },
    { index: 1, kind: "passTurn", cardIds: [] },
  ],
  ...overrides,
});

const renderTable = (seatView: SeatView, onAct = vi.fn()) =>
  render(<GundamTable view={seatView} names={{ player_one: "You", player_two: "Char" }} cards={cards} rejection={null} onAct={onAct} onConcede={vi.fn()} />);

afterEach(cleanup);

describe("Gundam table", () => {
  it("shows both players' shields and whose move it is", () => {
    renderTable(view());
    expect(within(screen.getByTestId("hud-player_one")).getByLabelText("6 shields")).toBeTruthy();
    expect(within(screen.getByTestId("hud-player_two")).getByLabelText("4 shields")).toBeTruthy();
    expect(screen.getByText("Your move")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zaku II, rested, 2 AP, 2 HP" })).toBeTruthy();
  });

  it("deploys a card through the engine's listed action for it", () => {
    const onAct = vi.fn();
    renderTable(view(), onAct);
    fireEvent.click(screen.getByRole("button", { name: "Gundam, has actions" }));
    expect(screen.getByText("Repair 1.")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("region", { name: "This card" })).getByRole("button", { name: "Deploy Gundam" }));
    expect(onAct).toHaveBeenCalledWith(0);
  });

  it("names attack targets and offers end turn as a main button", () => {
    const onAct = vi.fn();
    renderTable(
      view({
        players: { player_one: player("player_one", 6, [], [card("u1", "rx")]), player_two: player("player_two", 4, [], [card("z1", "zaku")]) },
        known: { u1: "rx", z1: "zaku" },
        actions: [
          { index: 0, kind: "enterBattle", cardIds: ["u1"], target: "direct" },
          { index: 1, kind: "enterBattle", cardIds: ["u1", "z1"], target: "z1" },
          { index: 2, kind: "passTurn", cardIds: [] },
        ],
      }),
      onAct,
    );
    fireEvent.click(screen.getByRole("button", { name: "Gundam, has actions" }));
    expect(screen.getByRole("button", { name: "Attack Char with Gundam" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Attack Zaku II with Gundam" }));
    expect(onAct).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "End turn" }));
    expect(onAct).toHaveBeenCalledWith(2);
  });

  it("shows an effect's prompt with yes and no", () => {
    const onAct = vi.fn();
    renderTable(
      view({
        prompt: { kind: "optional", text: "【Burst】Add this card to your hand.", sourceCardId: "rx" },
        actions: [
          { index: 0, kind: "resolveEffect", cardIds: [], optional: true },
          { index: 1, kind: "resolveEffect", cardIds: [], optional: false },
        ],
      }),
      onAct,
    );
    expect(screen.getByText("【Burst】Add this card to your hand.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect(onAct).toHaveBeenCalledWith(1);
  });

  it("shows no actions while waiting and the result once the game ends", () => {
    renderTable(view({ actor: "player_two", actions: [] }));
    expect(screen.getByText("Waiting for Char")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "End turn" })).toBeNull();
    cleanup();
    renderTable(view({ actor: undefined, actions: [], ended: true, winner: "player_one", endReason: "player_two has no shields remaining" }));
    expect(screen.getByText("You won!")).toBeTruthy();
  });
});
