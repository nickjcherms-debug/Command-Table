import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePreferencesStore } from "../../../../stores/preferencesStore";
import type { ChoiceView, PlayerView, SeatView } from "../../engine/types";
import { LorcanaTable } from "../LorcanaTable";

const NAMES = ["Ariel", "Stitch", "Moana", "Genie", "Maui"];
const cards = Object.fromEntries(NAMES.map((name) => [name, { id: name, name, cardType: "character", inkType: ["amber"], cost: 1, inkable: true }]));
const card = (name: string) => ({ id: `c-${name}`, definitionId: name, exerted: false, drying: false, damage: 0, keywords: [], cardsUnder: 0 });
const ids = (...names: string[]) => names.map((name) => `c-${name}`);
const player = (seat: PlayerView["seat"], hand: string[], play: string[]): PlayerView => ({
  seat, lore: 0, loreToWin: 20, inkAvailable: 0, inkTotal: 0, deckCount: 40, handCount: hand.length, hand: hand.map(card), play: play.map(card), inkwell: [], discard: [],
});
const choice = (over: Partial<ChoiceView>): ChoiceView => ({ id: "e1", sourceId: "c-Maui", kind: "target", min: 1, max: 1, canDecline: false, candidates: [], cards: NAMES.map(card), ...over });

function table(choices: ChoiceView[], hand: string[] = [], play: string[] = [], theirs: string[] = []) {
  const onChoose = vi.fn();
  const view: SeatView = {
    seat: "player_one", stateId: 1, turn: 3, turnSeat: "player_one", actor: "player_one", canPassTurn: false, pendingSourceIds: [], log: [], cues: [], actions: [], choices,
    players: { player_one: player("player_one", hand, play), player_two: player("player_two", [], theirs) },
  };
  render(<LorcanaTable view={view} names={{ player_one: "You", player_two: "Morwen" }} cards={cards} rejection={null} onAct={vi.fn()} onAlterHand={vi.fn()} onChoose={onChoose} onPass={vi.fn()} onConcede={vi.fn()} />);
  return onChoose;
}
const sheet = () => within(screen.getByRole("region", { name: "What to choose" }));
const tap = (name: string | RegExp) => fireEvent.click(sheet().getByRole("button", { name }));

afterEach(cleanup);

describe.each(["arcana", "classic"] as const)("what an effect asks (%s)", (layout) => {
  const show = (...args: Parameters<typeof table>) => {
    act(() => usePreferencesStore.getState().setHubTableLayout(layout));
    return table(...args);
  };

  it("discards exactly the cards tapped in the hand or the list", () => {
    const hand = ["Ariel", "Stitch", "Moana"];
    const onChoose = show([choice({ kind: "discard", min: 2, max: 2, candidates: [ids(...hand)] })], hand);
    fireEvent.click(within(screen.getByRole("region", { name: "Your hand" })).getByRole("button", { name: "Moana" }));
    expect((sheet().getByRole("button", { name: "Confirm (1 of 2)" }) as HTMLButtonElement).disabled).toBe(true);
    tap(/Ariel/);
    expect((sheet().getByRole("button", { name: "Stitch" }) as HTMLButtonElement).disabled).toBe(true);
    tap("Confirm (2 of 2)");
    expect(onChoose).toHaveBeenCalledWith("e1", { picks: ids("Moana", "Ariel") });
  });

  it("asks for each role in turn, and undoing the first undoes the second", () => {
    const onChoose = show([choice({ min: 2, max: 2, canDecline: true, roles: ["from", "to"], candidates: [ids("Ariel", "Stitch"), ids("Stitch")] })], [], ["Ariel"], ["Stitch"]);
    expect(sheet().getByText(/Take damage from/)).toBeTruthy();
    tap("Ariel");
    expect(sheet().getByText(/Move damage to/)).toBeTruthy();
    tap(/Stitch \(opponent's\)/);
    tap(/Ariel/);
    expect((sheet().getByRole("button", { name: "Confirm (0 of 2)" }) as HTMLButtonElement).disabled).toBe(true);
    tap("Ariel");
    tap(/Stitch/);
    tap("Confirm (2 of 2)");
    expect(onChoose).toHaveBeenCalledWith("e1", { picks: ids("Ariel", "Stitch") });
    tap("Don't use this");
    expect(onChoose).toHaveBeenLastCalledWith("e1", { decline: true });
  });

  it("places looked-at cards, keeps the hand to its limit and the order on the deck", () => {
    const looked = ids("Ariel", "Stitch", "Moana");
    const places = [
      { id: "h", zone: "hand", min: 1, max: 1, remainder: false, cardIds: ids("Ariel", "Moana") },
      { id: "b", zone: "deck-bottom", min: 0, max: null, remainder: true, cardIds: looked },
    ];
    const onChoose = show([choice({ kind: "look", max: 0, looked: { cardIds: looked, places } })]);
    const done = () => sheet().getByRole("button", { name: "Done" }) as HTMLButtonElement;
    const row = (name: string) => within(sheet().getByRole("group", { name }));
    expect(done().disabled).toBe(true);
    expect(row("Stitch").queryByRole("button", { name: "Hand" })).toBeNull();
    fireEvent.click(row("Ariel").getByRole("button", { name: "Hand" }));
    fireEvent.click(row("Moana").getByRole("button", { name: "Hand" }));
    fireEvent.click(row("Stitch").getByRole("button", { name: /Bottom of deck/ }));
    fireEvent.click(done());
    expect(onChoose).toHaveBeenCalledWith("e1", { places: [{ id: "h", cardIds: ids("Moana") }, { id: "b", cardIds: ids("Stitch", "Ariel") }] });
  });

  it("lets another waiting effect go first", () => {
    const onChoose = show([choice({ candidates: [ids("Ariel")] }), choice({ id: "e2", sourceId: "c-Genie", candidates: [["player_one", "player_two"]] })]);
    tap("Answer Genie first");
    tap("your opponent");
    tap("Confirm (1 of 1)");
    expect(onChoose).toHaveBeenCalledWith("e2", { picks: ["player_two"] });
  });
});
