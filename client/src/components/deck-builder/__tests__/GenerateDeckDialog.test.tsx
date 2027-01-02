import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnknownCommanderError, type RollResult } from "../../../services/deckGenerator";
import { loadRecentDecks } from "../../../services/deckGenerator/recentDecks";
import { GenerateDeckDialog } from "../GenerateDeckDialog";

const result = (commander = "Lifegain Commander"): RollResult => ({
  deck: { commander, cards: [{ name: "Swamp", count: 99 }] },
  tier: 2,
  summary: { lands: 38, creatures: 28, ramp: 10, draw: 12, removal: 11, averageCost: 3.14, price: 12345 },
});

const setup = (overrides: Partial<Parameters<typeof GenerateDeckDialog>[0]> = {}) => {
  const props = {
    open: true,
    onClose: vi.fn(),
    onOpenDeck: vi.fn(),
    generate: vi.fn(async () => result()),
    generateCommander: vi.fn(async () => "Elf Commander"),
    commanderNames: async () => ["Elf Commander", "Lifegain Commander"],
    save: vi.fn(async () => "Lifegain Commander"),
    ...overrides,
  };
  render(<GenerateDeckDialog {...props} />);
  return props;
};

describe("GenerateDeckDialog", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("generates from the theme, deck type, bracket and commander, then opens the saved deck", async () => {
    const props = setup();
    fireEvent.change(screen.getByRole("textbox", { name: /theme/i }), { target: { value: "lifegain" } });
    fireEvent.click(screen.getByRole("radio", { name: "Budget" }));
    fireEvent.click(screen.getByRole("radio", { name: /^2/ }));
    fireEvent.click(screen.getByRole("button", { name: "Generate deck" }));
    expect(within(await screen.findByRole("status")).getByText("Lifegain Commander")).toBeTruthy();
    expect(props.generate).toHaveBeenCalledWith({ target: 2, prompt: "lifegain", style: "budget", commander: "" });
    expect(loadRecentDecks()[0]).toMatchObject({ prompt: "lifegain", style: "budget", target: 2 });

    fireEvent.click(screen.getByRole("button", { name: "Open in deck builder" }));
    await waitFor(() => expect(props.onOpenDeck).toHaveBeenCalledWith("Lifegain Commander"));
    expect(props.save).toHaveBeenCalledWith(result().deck);
  });

  it("fills the commander field from Generate commander", async () => {
    const props = setup();
    fireEvent.change(screen.getByRole("textbox", { name: /theme/i }), { target: { value: "elves" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate commander" }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: /commander/i })).toHaveValue("Elf Commander"));
    expect(props.generateCommander).toHaveBeenCalledWith({ target: 3, prompt: "elves", style: "casual" });
  });

  it("reopens a recent deck", async () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "Generate deck" }));
    await screen.findByRole("status");
    const recent = screen.getByRole("list", { name: "Recent decks" });
    fireEvent.click(within(recent).getByRole("button", { name: /Open Lifegain Commander/ }));
    await waitFor(() => expect(props.onOpenDeck).toHaveBeenCalledWith("Lifegain Commander"));
  });

  it("shows what the deck is made of and its cards", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Generate deck" }));
    const status = within(await screen.findByRole("status"));
    expect(status.getByText("Lands").nextSibling).toHaveTextContent("38");
    expect(status.getByText("Average cost").nextSibling).toHaveTextContent("3.1");
    expect(status.getByText("Price, about").nextSibling).toHaveTextContent("$123");
    expect(status.getByText("99 Swamp")).toBeTruthy();
  });

  it("names a commander it can't use instead of offering to try again", async () => {
    setup({ generate: vi.fn().mockRejectedValue(new UnknownCommanderError("Nobody")) });
    fireEvent.change(screen.getByRole("combobox", { name: /commander/i }), { target: { value: "Nobody" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate deck" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nobody");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Generate deck" })).toBeEnabled();
  });

  it("says so when generating fails, and can try again", async () => {
    const generate = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(result());
    setup({ generate });
    fireEvent.click(screen.getByRole("button", { name: "Generate deck" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(within(await screen.findByRole("status")).getByText("Lifegain Commander")).toBeTruthy();
  });
});
