import type { ComponentProps } from "react";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DeckCompatibilityResult, UnsupportedCard } from "../../../services/deckCompatibility";
import type { DeckToken, PodGame } from "../../../types/deckLab";
import { CardSupportPanel, ColorSourcesPanel, GoldfishPanel, TokensPanel, WinRatePanel } from "../DeckLabPanels";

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

const game = (winner: number | null, rounds: number, unsupported_cards: string[] = [], cards_played: string[] = []): PodGame => ({ winner, turns: rounds * 4, rounds, unsupported_cards, cards_played });

function renderWinRate(games: PodGame[], props: Partial<ComponentProps<typeof WinRatePanel>> = {}) {
  const onRun = vi.fn();
  render(
    <WinRatePanel games={games} opponents={["Atraxa", "Krenko", "Talrand"]} state="idle" msLeft={null} onRun={onRun} onStop={() => {}} onReset={() => {}} {...props} />,
  );
  return { onRun };
}

describe("WinRatePanel", () => {
  it("summarises finished games in rounds and offers 10, 50 and 100 more", () => {
    const { onRun } = renderWinRate([game(0, 9), game(1, 11), game(null, 40)]);
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByText("10.0")).toBeInTheDocument();
    expect(screen.getByText(/Atraxa · Krenko · Talrand/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play 50 more" }));
    expect(onRun).toHaveBeenCalledWith(50);
  });

  it("shows no win count when too many games were left out, and names the cards", () => {
    renderWinRate([game(0, 9), game(0, 8, ["Odd Card"])]);
    expect(screen.queryByText("1 / 1")).not.toBeInTheDocument();
    expect(screen.getByText(/Too many games were left out.*Odd Card/)).toBeInTheDocument();
  });

  it("lists the best and worst cards once they have enough games", () => {
    renderWinRate([
      ...Array.from({ length: 5 }, () => game(0, 8, [], ["Sol Ring"])),
      ...Array.from({ length: 5 }, () => game(1, 8, [], ["Divination"])),
    ]);
    expect(within(screen.getByRole("table", { name: "Won most when played" })).getByRole("row", { name: /Sol Ring/ })).toHaveTextContent("5 / 5100%");
    expect(within(screen.getByRole("table", { name: "Won least when played" })).getByRole("row", { name: /Divination/ })).toHaveTextContent("0 / 50%");
  });

  it("says how many games a card needs before it is ranked", () => {
    renderWinRate([game(0, 8, [], ["Sol Ring"])]);
    expect(screen.getByText(/played in 5 counted games/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("only offers to stop while games are running, with the time left", () => {
    renderWinRate([game(0, 9)], { state: "playing", msLeft: 125_000 });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("About 2 min left");
  });
});

describe("TokensPanel", () => {
  const goblin = {
    token: { id: "g", body: { display_name: "Goblin", power: 1, toughness: 1, colors: ["Red"], subtypes: ["Goblin"] } },
    made_by: ["Krenko, Mob Boss", "Dragon Fodder"],
  } as unknown as DeckToken;

  it("names each token and the cards that make it", () => {
    render(<TokensPanel tokens={[goblin]} />);
    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent("Goblin 1/1");
    expect(item).toHaveTextContent("From Krenko, Mob Boss, Dragon Fodder");
  });

  it("tells a deck without tokens apart from a missing reading", () => {
    const { rerender } = render(<TokensPanel tokens={[]} />);
    expect(screen.getByText("None of these cards makes a token.")).toBeInTheDocument();
    rerender(<TokensPanel tokens={null} />);
    expect(screen.getByText(/isn't available/)).toBeInTheDocument();
  });
});

describe("CardSupportPanel", () => {
  const support = (unsupported_cards: UnsupportedCard[]) =>
    ({ unknown_cards: [], coverage: { total_unique: 80, supported_unique: 80 - unsupported_cards.length, unsupported_cards } }) as unknown as DeckCompatibilityResult;

  it("lists each unsupported card with the clause that fails", () => {
    render(<CardSupportPanel failed={false} support={support([{ name: "Odd Card", gaps: [], gap_details: [{ handler: "Effect:odd", source_text: "Do something odd." }] }])} />);
    expect(screen.getByText(/79 of 80 different cards/)).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Cards with unsupported effects" });
    expect(list).toHaveTextContent("Odd Card");
    expect(list).toHaveTextContent("Do something odd.");
  });

  it("says when every card is supported, and when the check failed", () => {
    const { rerender } = render(<CardSupportPanel failed={false} support={support([])} />);
    expect(screen.getByText("All 80 different cards are supported.")).toBeInTheDocument();
    rerender(<CardSupportPanel failed support={null} />);
    expect(screen.getByText(/isn't available/)).toBeInTheDocument();
  });
});
