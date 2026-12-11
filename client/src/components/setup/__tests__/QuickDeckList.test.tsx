import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { QuickDeckList } from "../QuickDeckList";

function seed(decks: Record<string, object>) {
  localStorage.clear();
  for (const name of Object.keys(decks)) {
    localStorage.setItem(`phase-deck:${name}`, JSON.stringify({ main: [{ name: "Forest", count: 20 }], sideboard: [] }));
  }
  localStorage.setItem("phase-deck-metadata", JSON.stringify(decks));
}

describe("QuickDeckList", () => {
  beforeEach(() => localStorage.clear());

  it("lists starred decks first, then the most recent, with records", () => {
    seed({
      Old: { addedAt: 1 },
      Recent: { addedAt: 1, lastPlayedAt: 500 },
      Starred: { addedAt: 1, starred: true, record: { wins: 3, losses: 1, draws: 0 } },
    });

    render(<QuickDeckList activeDeckName={null} onSelect={vi.fn()} onBrowseAll={vi.fn()} browseOpen={false} />);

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

    render(<QuickDeckList activeDeckName={null} onSelect={onSelect} onBrowseAll={vi.fn()} browseOpen={false} />);
    screen.getByRole("button", { name: /^Gruul/ }).click();

    expect(onSelect).toHaveBeenCalledWith("Gruul");
  });
});
