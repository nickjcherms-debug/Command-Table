import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

import { DeckBuilder } from "../DeckBuilder";
import type { CardSearchFilters } from "../CardSearch";
import { ACTIVE_DECK_KEY, STORAGE_KEY_PREFIX } from "../../../constants/storage";
import { installFifoWebLocks, resetSavedDeckLibraryForTests, uninstallWebLocks } from "../../../test/helpers/webLocks";

vi.mock("../../../hooks/useIsMobile", () => ({ useIsMobile: vi.fn(() => false) }));
const cardData = vi.hoisted(() => ({ cardDataCache: new Map(), cacheCards: () => undefined }));
vi.mock("../../../hooks/useDeckCardData", () => ({ useDeckCardData: () => cardData }));
vi.mock("../../../hooks/useDecks", () => ({ loadPreconDeckMap: vi.fn() }));
vi.mock("../../../services/commanderResolution", () => ({ resolveCommander: vi.fn(async (deck) => deck) }));
// The search panel stands in for the real one: a button that applies a text search.
vi.mock("../CardSearch", () => ({
  CardSearch: ({ onFiltersChange, filters }: { onFiltersChange: (f: CardSearchFilters) => void; filters: CardSearchFilters }) => (
    <button type="button" onClick={() => onFiltersChange({ ...filters, text: "landfall" })}>run-search</button>
  ),
}));
vi.mock("../DeckStack", () => ({ DeckStack: () => <div>Deck Stack</div> }));
vi.mock("../DeckList", () => ({
  DeckList: ({ deck }: { deck: { main: Array<{ name: string; count: number }> } }) => (
    <ul aria-label="deck-list">{deck.main.map((entry) => <li key={entry.name}>{entry.count} {entry.name}</li>)}</ul>
  ),
}));
vi.mock("../ManaCurve", () => ({ ManaCurve: () => <div>Mana Curve</div> }));
vi.mock("../CommanderPanel", () => ({ CommanderPanel: () => <div>Commander Panel</div> }));

const EMPTY: CardSearchFilters = { text: "", colors: [], type: "", sets: [], browseFormat: "all" };

function renderBuilder(onSearchFiltersChange = vi.fn()) {
  return render(
    <MemoryRouter initialEntries={["/db"]}>
      <Routes>
        <Route
          path="/db"
          element={
            <DeckBuilder
              format="Standard"
              onFormatChange={vi.fn()}
              initialDeckName="Deck A"
              backPath="/back"
              searchFilters={EMPTY}
              onSearchFiltersChange={onSearchFiltersChange}
              onResetSearch={vi.fn()}
            />
          }
        />
        <Route path="/setup" element={<div>setup page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  installFifoWebLocks();
  await resetSavedDeckLibraryForTests();
  // These tests were written against the list view; the builder now opens on Grid.
  localStorage.setItem("phase-deck-builder-view", "list");
  localStorage.setItem(
    STORAGE_KEY_PREFIX + "Deck A",
    JSON.stringify({ main: [{ name: "Alpha", count: 2 }], sideboard: [], format: "Standard" }),
  );
});

afterEach(() => {
  cleanup();
  uninstallWebLocks();
  localStorage.clear();
});

describe("Spellbooks deck builder layout", () => {
  it("drops the filters down from the top bar, brings results to the center on a search, and swaps back with View deck", async () => {
    const onSearchFiltersChange = vi.fn();
    renderBuilder(onSearchFiltersChange);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Deck name" })).toHaveValue("Deck A"));

    // Wide screens: the filters start folded away in a drop-down across the top.
    const searchBar = screen.getByRole("search", { name: "Search the archives" });
    const toggle = within(searchBar).getByRole("button", { name: /Search the archives/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(within(searchBar).queryByRole("button", { name: "run-search" })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(localStorage.getItem("phase-deck-builder-search-open")).toBe("1");
    expect(within(searchBar).getByRole("button", { name: "run-search" })).toBeTruthy();
    // The deck starts in the center, so the rail carries no second copy of the list.
    const viewDeck = screen.getByRole("button", { name: "View deck · 2" });
    expect(viewDeck.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("list", { name: "deck-list" })).toHaveLength(1);
    expect(within(screen.getByRole("tabpanel", { name: /info/i })).queryByRole("list", { name: "deck-list" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "run-search" }));
    expect(onSearchFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ text: "landfall" }));
    expect(screen.getByRole("button", { name: "Search results" }).getAttribute("aria-pressed")).toBe("true");
    // With results in the center, the deck list moves into the spellbook rail.
    const rail = screen.getByRole("tabpanel", { name: /info/i });
    expect(within(rail).getByRole("heading", { name: "Your spellbook" })).toBeTruthy();
    expect(within(rail).getByRole("list", { name: "deck-list" }).textContent).toContain("2 Alpha");
    expect(screen.getAllByRole("list", { name: "deck-list" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "View deck · 2" }));
    expect(screen.getByRole("heading", { name: "Your deck" })).toBeTruthy();
    expect(within(screen.getByRole("tabpanel", { name: /info/i })).queryByRole("list", { name: "deck-list" })).toBeNull();
  });

  it("folds the spellbook column away, but keeps it open in results view, since it holds the deck list", async () => {
    renderBuilder();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Deck name" })).toHaveValue("Deck A"));
    const rail = screen.getByRole("tabpanel", { name: /info/i });
    const strip = rail.querySelector("#deck-spellbook-strip")!;
    const toggle = within(rail).getByRole("button", { name: /Your spellbook/ });
    // The test window is 1024px wide, too narrow to open beside the cards, so it starts folded.
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(localStorage.getItem("phase-deck-builder-spellbook-open")).toBe("1");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(strip.className).toContain("md:hidden");
    expect(localStorage.getItem("phase-deck-builder-spellbook-open")).toBe("0");

    fireEvent.click(screen.getByRole("button", { name: "Search results" }));
    expect(strip.className).not.toContain("md:hidden");
    expect(within(rail).getByRole("list", { name: "deck-list" })).toBeTruthy();

    // Back in deck view the column stays folded as chosen.
    fireEvent.click(screen.getByRole("button", { name: "View deck · 2" }));
    expect(rail.querySelector("#deck-spellbook-strip")!.className).toContain("md:hidden");
  });

  it("folds the deck banner away while scrolling the cards, and only when there is room to scroll", async () => {
    const { container } = renderBuilder();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Deck name" })).toHaveValue("Deck A"));
    const scroller = container.querySelector("[data-deck-scroll]")!.querySelector<HTMLElement>(".h-full.overflow-y-auto")!;
    const scrollTo = (top: number, scrollHeight: number) => {
      Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: scrollHeight });
      Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 400 });
      scroller.scrollTop = top;
      fireEvent.scroll(scroller);
    };
    expect(container.querySelector("[data-deck-banner]")).not.toBeNull();

    scrollTo(120, 420); // a short deck: folding the banner would leave nothing to scroll
    expect(container.querySelector("[data-deck-banner]")).not.toBeNull();

    scrollTo(120, 2000);
    expect(container.querySelector("[data-deck-banner]")).toBeNull();
    // Folding must not remount the scroller, or the player would be thrown back to the top.
    expect(scroller.isConnected).toBe(true);
    scrollTo(30, 2000); // still scrolled: stays folded
    expect(container.querySelector("[data-deck-banner]")).toBeNull();
    scrollTo(0, 2000);
    expect(container.querySelector("[data-deck-banner]")).not.toBeNull();
  });

  it("offers Playtest vs AI only for a saved, unchanged deck and opens setup with it", async () => {
    renderBuilder();
    const nameInput = await screen.findByRole("textbox", { name: "Deck name" });
    await waitFor(() => expect(nameInput).toHaveValue("Deck A"));
    const playtest = screen.getByRole("button", { name: "Playtest vs AI" }) as HTMLButtonElement;
    await waitFor(() => expect(playtest.disabled).toBe(false));

    // An unsaved rename makes the deck dirty: playtest waits for a save.
    fireEvent.change(nameInput, { target: { value: "Deck B" } });
    expect(playtest.disabled).toBe(true);
    expect(playtest.title).toBe("Save the deck to playtest it");

    fireEvent.change(nameInput, { target: { value: "Deck A" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(playtest.disabled).toBe(false));
    fireEvent.click(playtest);
    expect(localStorage.getItem(ACTIVE_DECK_KEY)).toBe("Deck A");
    await screen.findByText("setup page");
  });
});
