import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadGameDecks } from "../../../../services/gameDecks";
import { DeckShelf } from "../DeckShelf";

describe("DeckShelf", () => {
  beforeEach(() => localStorage.clear());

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
});
