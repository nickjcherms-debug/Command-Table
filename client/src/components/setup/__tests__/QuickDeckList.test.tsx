import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const compat = vi.hoisted(() => ({ batch: vi.fn() }));
vi.mock("../../../services/deckCompatibility", () => ({ evaluateDeckCompatibilityBatch: compat.batch }));

import { QuickDeckList } from "../QuickDeckList";

function seed(decks: Record<string, object>) {
  localStorage.clear();
  for (const name of Object.keys(decks)) {
    localStorage.setItem(`phase-deck:${name}`, JSON.stringify({ main: [{ name: "Forest", count: 20 }], sideboard: [] }));
  }
  localStorage.setItem("phase-deck-metadata", JSON.stringify(decks));
}

describe("QuickDeckList", () => {
  afterEach(cleanup);
  beforeEach(() => {
    localStorage.clear();
    compat.batch.mockReset();
  });

  it("lists starred decks first, then the most recent, with records", () => {
    seed({
      Old: { addedAt: 1 },
      Recent: { addedAt: 1, lastPlayedAt: 500 },
      Starred: { addedAt: 1, starred: true, record: { wins: 3, losses: 1, draws: 0 } },
    });

    render(<QuickDeckList activeDeckName={null} onSelect={vi.fn()} onBrowseAll={vi.fn()} browseOpen={false} selectedFormat={null} selectedMatchType="Bo1" />);

    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => within(row).getAllByRole("button")[0].textContent)).toEqual([
      expect.stringContaining("Starred"),
      expect.stringContaining("Recent"),
      expect.stringContaining("Old"),
    ]);
    expect(within(rows[0]).getByText("3W–1L")).toBeInTheDocument();
  });

  it("selects a deck with one click", () => {
    seed({ Gruul: { addedAt: 1 } });
    const onSelect = vi.fn();

    render(<QuickDeckList activeDeckName={null} onSelect={onSelect} onBrowseAll={vi.fn()} browseOpen={false} selectedFormat={null} selectedMatchType="Bo1" />);
    screen.getByRole("button", { name: /^Gruul/ }).click();

    expect(onSelect).toHaveBeenCalledWith("Gruul");
  });

  const commanderList = (props = {}) => (
    <QuickDeckList activeDeckName={null} onSelect={vi.fn()} onBrowseAll={vi.fn()} browseOpen={false} selectedFormat="Commander" selectedMatchType="Bo1" {...props} />
  );

  it("lists only decks the engine calls legal in the chosen format, and fills the list past illegal ones", async () => {
    seed(Object.fromEntries([
      ...["A", "B", "C"].map((n, i) => [`Modern ${n}`, { addedAt: 100 - i }]),
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => [`Pod ${n}`, { addedAt: 50 - n }]),
    ]));
    compat.batch.mockImplementation(async ([{ name }]: [{ name: string }]) => ({
      [name]: { selected_format_compatible: name.startsWith("Pod") },
    }));

    render(commanderList());

    expect(screen.getByRole("status")).toHaveTextContent("Commander");
    const rows = await screen.findAllByRole("listitem");
    expect(rows).toHaveLength(6);
    expect(screen.queryByText(/^Modern/)).toBeNull();
    // Stops once the list is full: three illegal decks and six legal ones.
    expect(compat.batch).toHaveBeenCalledTimes(9);
  });

  it("says so when no saved deck fits the format", async () => {
    seed({ Affinity: { addedAt: 1 } });
    compat.batch.mockResolvedValue({ Affinity: { selected_format_compatible: false } });
    render(commanderList());
    expect(await screen.findByText(/None of your decks are legal in Commander/)).toBeInTheDocument();
  });

  it("still lists decks when card data cannot be read", async () => {
    seed({ Gruul: { addedAt: 1 } });
    compat.batch.mockRejectedValue(new Error("no card data"));
    render(commanderList());
    expect(await screen.findByRole("button", { name: /^Gruul/ })).toBeInTheDocument();
  });
});
