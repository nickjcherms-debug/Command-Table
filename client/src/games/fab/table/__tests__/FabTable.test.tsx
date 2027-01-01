import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CardInfo, CardView, PlayerView, SeatView } from "../../engine/types";
import { FabTable } from "../FabTable";

const card = (id: string, cardId: string, stats: CardView["stats"] = {}): CardView => ({ id, cardId, tapped: false, counters: [], stats });

const player = (seat: PlayerView["seat"], life: number, hand: PlayerView["hand"]): PlayerView => ({
  seat, life, actionPoints: 1, resourcePoints: 0, intellect: 4,
  hero: card(`${seat}-hero`, "hero"), deckCount: 30, handCount: hand.length, hand,
  arsenal: [], pitch: [], graveyard: [], banished: [], arena: [],
  equipment: { head: null, chest: null, arms: null, legs: null }, weapons: [], soulCount: 0,
});

const cards: Record<string, CardInfo> = {
  hero: { id: "hero", name: "Rhinar", types: ["Hero"], typeText: "Brute Hero", text: "", keywords: [], image: null, printing: null, playable: true },
  blow: { id: "blow", name: "Wrecking Ball", types: ["Action", "Attack"], typeText: "Brute Action – Attack", text: "Hits hard.", keywords: [], power: 6, image: null, printing: null, playable: true },
};

const view = (overrides: Partial<SeatView> = {}): SeatView => ({
  seat: "player_one", stateId: 7, log: [], cues: [], turn: 2, phase: "action", activeSeat: "player_one", prioritySeat: "player_one", actor: "player_one",
  ended: false, endReason: null, combat: null, stack: [],
  players: {
    player_one: player("player_one", 40, [card("h1", "blow", { power: 6, cost: 3, pitch: 1 })]),
    player_two: player("player_two", 32, [null, null]),
  },
  actions: [
    { index: 0, move: "pass", label: "Pass", cardIds: [] },
    { index: 1, move: "begin-play", label: "Play Wrecking Ball", cardIds: ["h1"] },
    { index: 2, move: "end-turn", label: "End turn", cardIds: [] },
  ],
  ...overrides,
});

const renderTable = (seatView: SeatView, onAct = vi.fn()) =>
  render(<FabTable view={seatView} names={{ player_one: "You", player_two: "Kano" }} cards={cards} rejection={null} onAct={onAct} onConcede={vi.fn()} />);

afterEach(cleanup);

describe("Flesh and Blood table", () => {
  it("shows both heroes' life and whose move it is", () => {
    renderTable(view());
    expect(within(screen.getByTestId("hud-player_one")).getByLabelText("40 life")).toBeTruthy();
    expect(within(screen.getByTestId("hud-player_two")).getByLabelText("32 life")).toBeTruthy();
    expect(screen.getByText("Your move")).toBeTruthy();
  });

  it("marks the engine's phase, and the combat step while a chain is open", () => {
    const { rerender } = renderTable(view());
    const now = () => screen.getByRole("list", { name: "Turn phases" }).querySelector('[aria-current="step"]')?.textContent;
    expect(now()).toBe("Action");
    const inCombat = view({ combat: { open: true, step: "defend", linkNumber: 1, active: null, closedLinks: 0 } });
    rerender(<FabTable view={inCombat} names={{ player_one: "You", player_two: "Kano" }} cards={cards} rejection={null} onAct={vi.fn()} onConcede={vi.fn()} />);
    expect(now()).toBe("Action · Defend");
  });

  it("opens the engine's log with the players' names filled in", () => {
    renderTable(view({ log: [{ id: 0, turn: 1, seat: "player_two", text: "{player_two} attacked {player_one} with Wrecking Ball." }] }));
    fireEvent.click(screen.getByRole("button", { name: "Game log" }));
    expect(within(screen.getByRole("log")).getByText("Kano attacked You with Wrecking Ball.")).toBeTruthy();
  });

  it("plays a card through the engine's listed action for it", () => {
    const onAct = vi.fn();
    renderTable(view(), onAct);
    fireEvent.click(screen.getByRole("button", { name: "Wrecking Ball, 6 power, has actions" }));
    expect(screen.getByText("Hits hard.")).toBeTruthy();
    const forCard = screen.getByRole("region", { name: "This card" });
    fireEvent.click(within(forCard).getByRole("button", { name: "Play Wrecking Ball" }));
    expect(onAct).toHaveBeenCalledWith(1);
  });

  it("shows attack against defense and what gets through", () => {
    const fight = (defense: number, damage: number) => view({ combat: { open: true, step: "reaction", linkNumber: 1, closedLinks: 0, active: { attack: card("a1", "blow", { power: 7 }), attacker: "player_two", defender: "player_one", power: 7, defense, damage, defenders: [] } } });
    renderTable(fight(5, 2));
    expect(screen.getByRole("img", { name: "7 power against 5 defense" })).toBeTruthy();
    expect(screen.getByText("2 damage gets through")).toBeTruthy();
    cleanup();
    renderTable(fight(8, 0));
    expect(screen.getByText("Fully blocked")).toBeTruthy();
  });

  it("plays a card from the banished zone", () => {
    const onAct = vi.fn();
    const you = { ...player("player_one", 40, []), banished: [card("b1", "blow", { power: 6 })] };
    renderTable(view({ players: { player_one: you, player_two: player("player_two", 32, []) }, actions: [{ index: 3, move: "begin-play", label: "Play Wrecking Ball", cardIds: ["b1"] }] }), onAct);
    fireEvent.click(screen.getByRole("button", { name: "Wrecking Ball, 6 power, has actions" }));
    fireEvent.click(within(screen.getByRole("region", { name: "This card" })).getByRole("button", { name: "Play Wrecking Ball" }));
    expect(onAct).toHaveBeenCalledWith(3);
  });

  it("offers pass and end turn as the main buttons", () => {
    const onAct = vi.fn();
    renderTable(view(), onAct);
    fireEvent.click(screen.getByRole("button", { name: "End turn" }));
    expect(onAct).toHaveBeenCalledWith(2);
  });

  it("shows no actions while waiting and the result once the game ends", () => {
    renderTable(view({ actor: "player_two", actions: [] }));
    expect(screen.getByText("Waiting for Kano")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pass" })).toBeNull();
    cleanup();
    renderTable(view({ actor: undefined, actions: [], ended: true, winner: "player_one", endReason: "life" }));
    expect(screen.getByText("You won!")).toBeTruthy();
    expect(screen.getByText("A hero reached 0 life")).toBeTruthy();
  });
});
