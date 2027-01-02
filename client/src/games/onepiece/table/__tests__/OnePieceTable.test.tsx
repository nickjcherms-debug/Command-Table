import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CardInfo, CardView, PlayerView, SeatView } from "../../engine/types";
import { OnePieceTable } from "../OnePieceTable";

const card = (id: string, cardId: string, extra: Partial<CardView> = {}): CardView => ({ id, cardId, rested: false, attachedDon: 0, power: 5000, cost: 3, ...extra });
const hidden: CardView = { id: null, cardId: null, rested: false, attachedDon: 0, power: null, cost: null };

const player = (seat: PlayerView["seat"], extra: Partial<PlayerView> = {}): PlayerView => ({
  seat, name: seat, leader: card(`${seat}-leader`, "L", { cost: null }), characters: [null, null, null, null, null], stage: null, hand: [], handCount: 0,
  life: [hidden, hidden, hidden, hidden], deckCount: 40, trash: [], don: { active: 2, rested: 1, deck: 7 }, ...extra,
});

const info = (id: string, name: string, type: CardInfo["type"] = "character"): CardInfo => ({ id, name, type, colors: ["red"], text: `${name} text`, image: null, playable: true });
const cards = { L: info("L", "Captain", "leader"), A: info("A", "Gunner"), B: info("B", "Cook"), T: info("T", "Old Raft") };

const view = (overrides: Partial<SeatView> = {}): SeatView => ({
  seat: "player_one", stateId: 4, status: "active", phase: "main", turn: 5, turnSeat: "player_one", actor: "player_one", ended: false, winner: undefined, endReason: null,
  players: {
    player_one: player("player_one", { characters: [card("a1", "A"), null, null, null, null], hand: [card("h1", "B"), card("h2", "B")], trash: [card("t1", "T")] }),
    player_two: player("player_two", { characters: [card("b1", "B", { rested: true }), null, null, null, null], handCount: 5, hand: [hidden, hidden, hidden, hidden, hidden] }),
  },
  battle: null, prompt: null,
  actions: [
    { index: 0, kind: "declareAttack", label: "Attack", sourceId: "a1", targetId: "player_two-leader" },
    { index: 1, kind: "declareAttack", label: "Attack", sourceId: "a1", targetId: "b1" },
    { index: 2, kind: "endTurn", label: "End turn" },
  ],
  log: [], cues: [], skipped: [], ...overrides,
});

function renderTable(seatView: SeatView) {
  const onAct = vi.fn();
  const onAnswer = vi.fn();
  render(<OnePieceTable view={seatView} names={{ player_one: "You", player_two: "Rival" }} cards={cards} rejection={null} onAct={onAct} onAnswer={onAnswer} onConcede={vi.fn()} />);
  return { onAct, onAnswer };
}

afterEach(cleanup);

describe("One Piece table", () => {
  it.each([0, 2000])("labels the pending counter window after %i power in counters", (counter) => {
    renderTable(view({
      actions: [],
      battle: { step: "block", attackerId: "a1", targetId: "player_two-leader", blockerId: null, attackPower: 5000, defensePower: 5000 + counter, counter },
      prompt: { kind: "selectCards", title: "Counter step", text: "Use Counter cards", sourceCardId: null, options: [], min: 0, max: 1 },
    }));
    expect(screen.queryByText("Block step")).toBeNull();
    expect(screen.getByText("Counter step", { selector: "span[aria-live]" })).toBeInTheDocument();
  });

  it("shows both sides' Life, DON!! and piles", () => {
    renderTable(view());
    expect(screen.getAllByRole("img", { name: "4 Life cards" })).toHaveLength(2);
    expect(within(screen.getByTestId("hud-player_two")).getByText("Hand 5")).toBeTruthy();
    expect(screen.getAllByRole("img", { name: "DON!!: 7" })).toHaveLength(2);
    expect(screen.getByText("Your move")).toBeTruthy();
  });

  it("attacks by picking a card, then the card it attacks", () => {
    const { onAct } = renderTable(view());
    fireEvent.click(screen.getByRole("button", { name: "Gunner, 5000 power, has actions" }));
    fireEvent.click(screen.getByRole("button", { name: "Cook, rested, 5000 power, can be attacked" }));
    expect(onAct).toHaveBeenCalledWith(1);
  });

  it("answers a question with cards picked on the table, up to the engine's limit", () => {
    const options = [{ id: "h1", label: "Cook", cardId: "B" }, { id: "h2", label: "Cook", cardId: "B" }];
    const { onAnswer } = renderTable(view({ actions: [], prompt: { kind: "selectCards", title: "Counter", text: "Use Counter cards", sourceCardId: null, options, min: 0, max: 1 } }));
    const hand = within(screen.getByRole("region", { name: "Your hand" })).getAllByRole("button");
    fireEvent.click(hand[0]!);
    fireEvent.click(hand[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Confirm (1)" }));
    expect(onAnswer).toHaveBeenCalledWith({ selectedIds: ["h2"] });
  });

  it("opens the trash to read its cards", () => {
    renderTable(view());
    fireEvent.click(screen.getByRole("button", { name: "Trash: 1" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "You: trash" })).getByRole("button", { name: /Old Raft/ }));
    expect(screen.getByText("Old Raft text")).toBeTruthy();
  });

  it("says who won and why", () => {
    renderTable(view({ actor: undefined, actions: [], ended: true, winner: "player_one", endReason: "leaderDamage" }));
    expect(screen.getByText("You won!")).toBeTruthy();
    expect(screen.getByText("A Leader took damage with no Life cards left")).toBeTruthy();
  });
});
