import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDeckMeta } from "../../../constants/storage";
import type { RollResult } from "../../../services/deckGenerator";
import { RollDeckDialog } from "../RollDeckDialog";

const rolled = (tier: RollResult["tier"]): RollResult => ({
  deck: { commander: "Black Commander", cards: [{ name: "Swamp", count: 99 }] },
  tier,
  summary: { lands: 38, creatures: 28, ramp: 10, draw: 12, removal: 11, averageCost: 3.14, price: 12345 },
});

describe("RollDeckDialog", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("rolls for the chosen bracket, bracket 3 by default", async () => {
    const roll = vi.fn(async () => rolled(4));
    render(<RollDeckDialog open onClose={vi.fn()} onPlay={vi.fn()} roll={roll} />);
    expect(screen.getByRole("radio", { name: /3/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /4/ }));
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    expect(await screen.findByText("Black Commander")).toBeTruthy();
    expect(roll).toHaveBeenCalledWith(4);
    expect(screen.getByText(/100 cards/)).toBeTruthy();
    expect(screen.getByText(/checked: bracket 4/i)).toBeTruthy();
  });

  it("says when the bracket could not be checked", async () => {
    render(<RollDeckDialog open onClose={vi.fn()} onPlay={vi.fn()} roll={async () => rolled(null)} />);
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    expect(await screen.findByText(/bracket not checked/i)).toBeTruthy();
  });

  it("saves the deck as rolled and plays it", async () => {
    const onPlay = vi.fn();
    render(<RollDeckDialog open onClose={vi.fn()} onPlay={onPlay} roll={async () => rolled(3)} />);
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    fireEvent.click(await screen.findByRole("button", { name: "Play this deck" }));
    await vi.waitFor(() => expect(onPlay).toHaveBeenCalledWith("Rolled · Black Commander"));
    expect(getDeckMeta("Rolled · Black Commander")?.rolled).toBe(true);
  });

  it("offers a retry when the card pool does not load", async () => {
    const roll = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(rolled(3));
    render(<RollDeckDialog open onClose={vi.fn()} onPlay={vi.fn()} roll={roll} />);
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Black Commander")).toBeTruthy();
  });

  it("is ready to roll again when reopened after playing a deck", async () => {
    const props = { onClose: vi.fn(), onPlay: vi.fn(), roll: async () => rolled(3) };
    const { rerender } = render(<RollDeckDialog open {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    fireEvent.click(await screen.findByRole("button", { name: "Play this deck" }));
    await vi.waitFor(() => expect(props.onPlay).toHaveBeenCalled());
    rerender(<RollDeckDialog open={false} {...props} />);
    rerender(<RollDeckDialog open {...props} />);
    expect(await screen.findByRole("button", { name: "Roll" })).toBeEnabled();
    expect(screen.getByRole("radio", { name: /4/ })).toBeEnabled();
  });

  it("shows the error and a retry when saving the deck fails", async () => {
    const storage = await import("../../../services/deckGenerator/rolledDecks");
    const save = vi.spyOn(storage, "saveRolledDeck").mockRejectedValueOnce(new Error("busy"));
    render(<RollDeckDialog open onClose={vi.fn()} onPlay={vi.fn()} roll={async () => rolled(3)} />);
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    fireEvent.click(await screen.findByRole("button", { name: "Play this deck" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    save.mockRestore();
  });
});
