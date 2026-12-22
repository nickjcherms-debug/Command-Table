import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadGameDecks } from "../../../../services/gameDecks";
import { DeckShelf } from "../DeckShelf";

describe("DeckShelf", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("checks a pasted list with the engine and saves it with the verdict", async () => {
    const check = vi.fn().mockResolvedValue({ ok: false, cards: 12, errors: ["too few cards"] });
    const onChange = vi.fn();
    render(<DeckShelf game="lorcana" check={check} placeholder="list" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Deck name"), { target: { value: "Mine" } });
    fireEvent.change(screen.getByLabelText("Decklist"), { target: { value: "12 Card" } });
    fireEvent.click(screen.getByRole("button", { name: "Check and save" }));
    await waitFor(() => expect(screen.getByText("too few cards")).toBeTruthy());
    expect(check).toHaveBeenCalledWith("12 Card");
    expect(loadGameDecks("lorcana")).toMatchObject([{ name: "Mine", legal: false, text: "12 Card" }]);
    expect(screen.getByText("Not legal")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Delete Mine" }));
    expect(loadGameDecks("lorcana")).toEqual([]);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("saves the deck open in a game's own builder and hands a saved deck back to it", async () => {
    const check = vi.fn().mockResolvedValue({ ok: true, cards: 50, errors: [] });
    const onUse = vi.fn();
    render(
      <DeckShelf game="onepiece" check={check} placeholder="list" onChange={() => {}} currentText={() => "Leader: OP01-001"} onUse={onUse} />,
    );
    fireEvent.change(screen.getByLabelText("Deck name"), { target: { value: "Straw Hats" } });
    fireEvent.click(screen.getByRole("button", { name: "Save the deck in the builder" }));
    await waitFor(() => expect(loadGameDecks("onepiece")).toMatchObject([{ name: "Straw Hats", text: "Leader: OP01-001", legal: true }]));

    fireEvent.click(screen.getByRole("button", { name: "Use Straw Hats" }));
    expect(onUse).toHaveBeenCalledWith(expect.objectContaining({ name: "Straw Hats", text: "Leader: OP01-001" }));
  });
});
