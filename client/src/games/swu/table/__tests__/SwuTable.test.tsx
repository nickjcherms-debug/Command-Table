import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CardInfo, CardView, PlayerView, PromptState, SeatView } from "../../engine/types";
import { SwuTable } from "../SwuTable";

const card = (uuid: string, name: string, zone: string, extra: Partial<CardView> = {}): CardView => ({
  uuid, id: uuid, name, zone, controllerId: "p1", ownerId: "p1", aspects: ["heroism"], ...extra,
});
const hidden = (zone: string): CardView => ({ zone, controllerId: "p2", ownerId: "p2" });

const player = (id: "p1" | "p2", name: string, extra: Partial<PlayerView> = {}, piles: Partial<PlayerView["cardPiles"]> = {}): PlayerView => ({
  id, name, hasInitiative: id === "p1", availableResources: 3, numCardsInDeck: 40, isActionPhaseActivePlayer: id === "p1",
  leaders: [card(`${id}-leader`, id === "p1" ? "Luke Skywalker" : "Darth Vader", "base", { type: "leader", power: 4, hp: 7 })],
  base: card(`${id}-base`, id === "p1" ? "Echo Base" : "Tarkintown", "base", { type: "base", hp: 30, damage: id === "p1" ? 4 : 0 }),
  promptState: {},
  cardPiles: { hand: [], resources: [], groundArena: [], spaceArena: [], discard: [], ...piles },
  ...extra,
});

const cards: Record<string, CardInfo> = {
  wing: { id: "wing", title: "Alliance X-Wing", subtitle: null, cost: 2, power: 2, hp: 3, text: "", deployBox: null, epicAction: null, traits: ["Rebel", "Vehicle"], keywords: [], aspects: [], types: ["unit"], arena: "space" },
  trooper: { id: "trooper", title: "Death Trooper", subtitle: null, cost: 3, power: 3, hp: 3, text: "When Played: Deal 2 damage to a friendly ground unit and an enemy ground unit.", deployBox: null, epicAction: null, traits: ["Imperial"], keywords: [], aspects: [], types: ["unit"], arena: "ground" },
};

const actionWindow: PromptState = {
  menuTitle: "Choose an action",
  promptUuid: "prompt-1",
  buttons: [
    { text: "Pass", arg: "pass", uuid: "prompt-1" },
    { text: "Claim Initiative", arg: "claimInitiative", uuid: "prompt-1" },
  ],
};

const view = (overrides: Partial<SeatView> = {}): SeatView => ({
  seat: "player_one", phase: "action", initiativeClaimed: false, newMessages: [], cues: [], ended: false, endReason: null, actors: ["player_one"],
  players: {
    p1: player("p1", "You", { promptState: actionWindow }, { hand: [card("wing", "Alliance X-Wing", "hand", { selectable: true, power: 2, hp: 3 })] }),
    p2: player("p2", "AI", {}, { hand: [hidden("hand"), hidden("hand")], groundArena: [card("trooper", "Death Trooper", "groundArena", { controllerId: "p2", power: 3, hp: 3, damage: 1, exhausted: true })] }),
  },
  ...overrides,
});

const renderTable = (seatView: SeatView, onAct = vi.fn()) =>
  render(<SwuTable view={seatView} names={{ player_one: "You", player_two: "AI" }} cards={cards} log={[{ message: [{ name: "AI", type: "player" }, " plays ", { name: "Death Trooper", type: "card" }] }]} rejection={null} onAct={onAct} onConcede={vi.fn()} />);

afterEach(cleanup);

describe("Star Wars: Unlimited table", () => {
  it("shows each side's base, hand counts and the AI's units, with the AI's hand face down", () => {
    renderTable(view());
    expect(within(screen.getByTestId("hud-player_one")).getByText("Base damage 4 / 30")).toBeTruthy();
    expect(within(screen.getByTestId("hud-player_two")).getByText("Hand 2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Death Trooper, exhausted, 3 power, 3 HP, 1 damage" })).toBeTruthy();
    expect(screen.getByText("Your move")).toBeTruthy();
    expect(screen.getByText("AI plays Death Trooper")).toBeTruthy();
  });

  it("sends a card click for a card the engine marks selectable", () => {
    const onAct = vi.fn();
    renderTable(view(), onAct);
    fireEvent.click(screen.getByRole("button", { name: "Alliance X-Wing, 2 power, 3 HP, can be chosen" }));
    expect(onAct).toHaveBeenCalledWith({ type: "card", uuid: "wing" });
  });

  describe("pictures", () => {
    const leaderInfo = (image: string | null, backImage: string | null): CardInfo => ({ ...cards.wing!, id: "p1-leader", title: "Luke Skywalker", types: ["leader"], image, backImage });
    const withLeader = (info: CardInfo, zone: string) => {
      const seatView = view();
      const leader = card("p1-leader", "Luke Skywalker", zone);
      seatView.players.p1.leaders = zone === "base" ? [leader] : [];
      seatView.players.p1.cardPiles.groundArena = zone === "base" ? [] : [leader];
      const { container } = render(<SwuTable view={seatView} names={{ player_one: "You", player_two: "AI" }} cards={{ ...cards, "p1-leader": info }} log={[]} rejection={null} onAct={vi.fn()} onConcede={vi.fn()} />);
      return container;
    };

    it("shows a leader's front in the command zone and its other side once deployed", () => {
      expect(withLeader(leaderInfo("front.webp", "back.webp"), "base").querySelector("img")?.getAttribute("src")).toBe("front.webp");
      cleanup();
      expect(withLeader(leaderInfo("front.webp", "back.webp"), "groundArena").querySelector("img")?.getAttribute("src")).toBe("back.webp");
      cleanup();
      expect(withLeader(leaderInfo("front.webp", null), "groundArena").querySelector("img")).toBeNull();
    });

    it("turns a leader picture stored on its side, and falls back to the name when one fails", () => {
      const img = withLeader(leaderInfo("front.webp", null), "base").querySelector("img")!;
      Object.defineProperties(img, { naturalWidth: { value: 400 }, naturalHeight: { value: 557 } });
      fireEvent.load(img);
      expect(img.className).toBe("match-sideways");
      fireEvent.error(img);
      expect(within(screen.getByRole("button", { name: "Luke Skywalker" })).getByText("Luke Skywalker")).toBeTruthy();
    });
  });

  it("shows a card's text instead of acting when it can't be chosen", () => {
    const onAct = vi.fn();
    renderTable(view(), onAct);
    fireEvent.click(screen.getByRole("button", { name: "Death Trooper, exhausted, 3 power, 3 HP, 1 damage" }));
    expect(onAct).not.toHaveBeenCalled();
    expect(screen.getByText("When Played: Deal 2 damage to a friendly ground unit and an enemy ground unit.")).toBeTruthy();
  });

  it("lets a prompt choose a card in a discard pile", () => {
    const onAct = vi.fn();
    const discard = [card("trooper", "Death Trooper", "discard", { selectable: true, power: 3, hp: 3 })];
    renderTable(view({ players: { p1: player("p1", "You", { promptState: actionWindow }, { discard }), p2: player("p2", "AI") } }), onAct);
    const pile = screen.getByRole("group", { name: "You's discard" });
    fireEvent.click(within(pile).getByRole("button", { name: /Death Trooper/ }));
    expect(onAct).toHaveBeenCalledWith({ type: "card", uuid: "trooper" });
  });

  it("answers the prompt with its own buttons", () => {
    const onAct = vi.fn();
    renderTable(view(), onAct);
    expect(screen.getByText("Choose an action")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Claim Initiative" }));
    expect(onAct).toHaveBeenCalledWith({ type: "button", arg: "claimInitiative", uuid: "prompt-1", method: undefined });
  });

  it("chooses from displayed cards and per-card buttons", () => {
    const onAct = vi.fn();
    const prompt: PromptState = {
      menuTitle: "Select a card to put in your hand",
      promptUuid: "prompt-2",
      displayCards: [{ cardUuid: "Card_9", name: "Alliance X-Wing", selectionState: "selectable" }],
      perCardButtons: [{ text: "Put on top", arg: "top" }],
    };
    renderTable(view({ players: { ...view().players, p1: player("p1", "You", { promptState: prompt }) } }), onAct);
    expect(screen.getByText("Alliance X-Wing")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Put on top" }));
    expect(onAct).toHaveBeenCalledWith({ type: "perCard", arg: "top", cardUuid: "Card_9", method: undefined });
  });

  it("distributes damage among the targets the engine allows", () => {
    const onAct = vi.fn();
    const prompt: PromptState = { menuTitle: "Distribute 2 damage", promptUuid: "prompt-3", distributeAmongTargets: { type: "distributeDamage", amount: 2 } };
    const target = card("trooper", "Death Trooper", "groundArena", { controllerId: "p2", selectable: true, hp: 3 });
    renderTable(view({ players: { p1: player("p1", "You", { promptState: prompt }), p2: player("p2", "AI", {}, { groundArena: [target] }) } }), onAct);
    fireEvent.click(screen.getByRole("button", { name: "One more to Death Trooper" }));
    fireEvent.click(screen.getByRole("button", { name: "One more to Death Trooper" }));
    expect(screen.getByText("Assigned 2 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onAct).toHaveBeenCalledWith({ type: "distribute", values: [{ uuid: "trooper", amount: 2 }] });
  });

  it("hides the prompt while waiting and shows the result at the end", () => {
    renderTable(view({ actors: ["player_two"], players: { ...view().players, p1: player("p1", "You") } }));
    expect(screen.getByText("Waiting for AI")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Claim Initiative" })).toBeNull();
    cleanup();
    renderTable(view({ actors: [], ended: true, winner: "player_one", endReason: "gameRules" }));
    expect(screen.getByText("You won!")).toBeTruthy();
  });
});
