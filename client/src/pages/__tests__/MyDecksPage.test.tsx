import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";

import { DECK_METADATA_KEY, STORAGE_KEY_PREFIX } from "../../constants/storage";
import { MyDecksPage } from "../MyDecksPage";

vi.mock("../../components/menu/MenuParticles", () => ({
  MenuParticles: () => null,
}));

vi.mock("../../hooks/useCardImage", () => ({
  useCardImage: () => ({ src: null, isLoading: false }),
}));

vi.mock("../../services/deckCompatibility", () => ({
  evaluateDeckCompatibilityBatch: vi.fn().mockResolvedValue({}),
}));

vi.mock("../../hooks/useBracketEstimate", () => ({
  useBracketEstimate: () => ({ estimate: null, loading: false, unsupported: false }),
}));

vi.mock("../../adapter/wasm-adapter", () => ({
  getSharedAdapter: () => ({ warmCardDatabase: vi.fn().mockResolvedValue(undefined) }),
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}{location.search}</div>;
}

function renderMyDecksPage() {
  return render(
    <MemoryRouter initialEntries={["/my-decks"]}>
      <LocationProbe />
      <Routes>
        <Route path="/my-decks" element={<MyDecksPage />} />
        <Route path="/deck-builder" element={<div>Deck Builder</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("MyDecksPage", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      STORAGE_KEY_PREFIX + "Test Deck",
      JSON.stringify({ main: [{ name: "Island", count: 60 }], sideboard: [] }),
    );
  });

  afterEach(() => {
    cleanup();
  });

  it("routes create entry point to deck builder", () => {
    renderMyDecksPage();

    fireEvent.click(screen.getByRole("button", { name: "Create New" }));
    expect(screen.getByTestId("location").textContent).toBe(
      "/deck-builder?create=1&returnTo=%2Fmy-decks",
    );
  });

  it("routes edit entry point to deck builder with selected deck", async () => {
    renderMyDecksPage();

    fireEvent.click(await screen.findByText("Test Deck"));
    expect(screen.getByTestId("location").textContent).toBe(
      "/deck-builder?deck=Test%20Deck&returnTo=%2Fmy-decks",
    );
  });

  it("shows deck statistics, sorts by win rate and opens the analysis", async () => {
    for (const name of ["Alpha", "Beta"]) localStorage.setItem(STORAGE_KEY_PREFIX + name, JSON.stringify({ main: [{ name: "Island", count: 60 }], sideboard: [] }));
    localStorage.setItem(DECK_METADATA_KEY, JSON.stringify({
      Alpha: { addedAt: 1, record: { wins: 1, losses: 4, draws: 0 } },
      Beta: { addedAt: 1, record: { wins: 4, losses: 1, draws: 0 } },
    }));
    renderMyDecksPage();
    const stats = await screen.findByLabelText("Your deck statistics");
    expect(stats.textContent).toContain("50%");
    expect(stats.textContent).toContain("Beta");

    fireEvent.click(screen.getByRole("button", { name: /^Name/ }));
    fireEvent.click(await screen.findByText("Win rate", { selector: "[role=dialog] *, [role=menu] *, [role=listbox] *, button *, button" }));
    const order = screen.getAllByRole("button", { name: /^Analyze / }).map((button) => button.getAttribute("aria-label"));
    expect(order.slice(0, 3)).toEqual(["Analyze Beta", "Analyze Alpha", "Analyze Test Deck"]);

    fireEvent.click(screen.getByRole("button", { name: "Analyze Beta" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("80%");
    expect(screen.getByTestId("location").textContent).toBe("/my-decks");
  });
});
