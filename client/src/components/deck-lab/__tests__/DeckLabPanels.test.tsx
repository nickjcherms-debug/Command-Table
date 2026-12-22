import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ColorSourcesPanel, GoldfishPanel, WinRatePanel } from "../DeckLabPanels";

afterEach(cleanup);

describe("ColorSourcesPanel", () => {
  it("lists only the colours the deck produces or pays", () => {
    render(<ColorSourcesPanel sources={{ sources: [0, 2, 1, 0, 3], pips: [0, 4, 0, 1, 2], unknown: [] }} />);
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    // Header plus blue, black, red and green; white has neither.
    expect(rows).toHaveLength(5);
    expect(screen.getByRole("rowheader", { name: /Blue/ }).closest("tr")).toHaveTextContent("24");
  });
});

describe("GoldfishPanel", () => {
  it("explains itself without a reading", () => {
    render(<GoldfishPanel goldfish={null} />);
    expect(screen.getByText(/need a commander/i)).toBeInTheDocument();
  });

  it("shows the rates and one row per turn", () => {
    render(
      <GoldfishPanel
        goldfish={{
          library: 99,
          lands: 37,
          ramp: 9,
          commander_mana_value: 4,
          unknown: [],
          rates: {
            games: 5000,
            mulligan_rate: 0.21,
            commander_by_turn: [0, 0, 0.1, 0.55, 0.8, 0.9, 0.95, 0.97],
            median_commander_turn: 4,
            four_lands_by_turn_four: 0.62,
            two_or_fewer_lands_on_turn_three: 0.14,
          },
        }}
      />,
    );
    expect(screen.getByText("21%")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(8);
  });
});

describe("WinRatePanel", () => {
  it("summarises finished games", () => {
    render(
      <WinRatePanel
        games={[
          { winner: 0, turns: 9 },
          { winner: 1, turns: 11 },
          { winner: null, turns: 40 },
        ]}
        state="idle"
        onRun={() => {}}
        onStop={() => {}}
      />,
    );
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Play 4 more/ })).toBeEnabled();
  });
});
