import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DeckLabPage } from "../DeckLabPage";

vi.mock("../../components/card/CardImage", () => ({ CardImage: ({ cardName }: { cardName: string }) => <span data-card={cardName}>{cardName}</span> }));
vi.mock("../../hooks/useDeckSignals", () => ({ useDeckSignals: () => ({ signals: null, loading: false, outcome: null }) }));
vi.mock("../../hooks/useBracketEstimate", () => ({ useBracketEstimate: () => ({ estimate: null, loading: false, outcome: null }) }));
vi.mock("../../hooks/useDeckCardData", () => ({
  useDeckCardData: (names: string[]) => ({
    cardDataCache: new Map(names.map((name) => [name, { name, cmc: name === "Swamp" ? 0 : 3, type_line: name === "Swamp" ? "Basic Land — Swamp" : "Creature — Demon" }])),
    cacheCards: () => {},
  }),
}));

const DECK = "Demons";
function seedDeck() {
  localStorage.setItem(
    `phase-deck:${DECK}`,
    JSON.stringify({
      commander: [{ name: "K'rrik, Son of Yawgmoth" }],
      main: [{ name: "Swamp", count: 36 }, ...Array.from({ length: 63 }, (_, i) => ({ name: `Demon ${i}`, count: 1 }))],
      sideboard: [],
    }),
  );
}

function renderLab(deck = DECK) {
  return render(
    <MemoryRouter initialEntries={[`/deck-lab?deck=${encodeURIComponent(deck)}`]}>
      <Routes>
        <Route path="/deck-lab" element={<DeckLabPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("DeckLabPage", () => {
  beforeEach(() => {
    localStorage.clear();
    seedDeck();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("names the deck and sums it up", () => {
    renderLab();
    expect(screen.getByRole("heading", { level: 1, name: DECK })).toBeTruthy();
    const overview = screen.getByRole("list", { name: "Deck overview" });
    expect(within(overview).getByText("100")).toBeTruthy();
    expect(within(overview).getByText("36")).toBeTruthy();
    // 63 spells at 3, lands excluded: average mana value 3.00.
    expect(within(overview).getByText("3.00")).toBeTruthy();
  });

  it("deals a seven-card sample hand and a new one on request", () => {
    renderLab();
    const hand = screen.getByRole("list", { name: "Sample hand" });
    const first = within(hand).getAllByRole("listitem").map((item) => item.textContent);
    expect(first).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "Draw another hand" }));
    const second = within(screen.getByRole("list", { name: "Sample hand" })).getAllByRole("listitem").map((item) => item.textContent);
    expect(second).toHaveLength(7);
    expect(second).not.toEqual(first);
  });

  it("shows the odds of each land count in the opening hand", () => {
    renderLab();
    const odds = screen.getByRole("table", { name: "Lands in your opening hand" });
    const three = within(odds).getByRole("row", { name: /^3 / });
    expect(three.textContent).toContain("28.6%");
  });

  it("says when the deck is not found and links back to the decks", () => {
    renderLab("Missing");
    expect(screen.getByText(/couldn't find a deck called “Missing”/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to your decks" }).getAttribute("href")).toBe("/my-decks");
  });
});
