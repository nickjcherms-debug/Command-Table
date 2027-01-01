import { describe, expect, it } from "vitest";

import type { PodGame } from "../../../types/deckLab";
import { summarizeCardResults, summarizePodGames, wilsonInterval } from "../winRate";

describe("wilsonInterval", () => {
  it("has no range before any game finishes", () => {
    expect(wilsonInterval(0, 0)).toBeNull();
  });

  it("gives the 95% Wilson score range", () => {
    const [low, high] = wilsonInterval(5, 10)!;
    expect(low).toBeCloseTo(0.2366, 4);
    expect(high).toBeCloseTo(0.7634, 4);
  });

  it("stays inside 0 to 1 at the edges", () => {
    const [low, high] = wilsonInterval(0, 4)!;
    expect(low).toBe(0);
    expect(high).toBeCloseTo(0.4899, 4);
  });
});

const game = (winner: number | null, rounds: number, unsupported_cards: string[] = [], cards_played: string[] = []): PodGame => ({
  winner,
  turns: rounds * 4,
  rounds,
  unsupported_cards,
  cards_played,
});

describe("summarizePodGames", () => {
  it("counts wins for seat 0 among finished games and sets capped games apart", () => {
    const summary = summarizePodGames([game(0, 8), game(2, 10), game(null, 30), game(0, 6)]);
    expect(summary).toMatchObject({ played: 4, counted: 3, wins: 2, withheld: 0, noResult: 1, averageRounds: 8 });
    expect(summary.range).toEqual(wilsonInterval(2, 3));
  });

  it("leaves out a won game that reached an unsupported card and names the card", () => {
    const clean = Array.from({ length: 9 }, () => game(1, 10));
    const summary = summarizePodGames([...clean, game(0, 4, ["Odd Card"])]);
    expect(summary).toMatchObject({ counted: 9, wins: 0, withheld: 1, withheldCards: ["Odd Card"], averageRounds: 10, tooManyWithheld: false });
    expect(summary.range).toEqual(wilsonInterval(0, 9));
  });

  it("gives no range once more than a tenth of the games are left out", () => {
    const summary = summarizePodGames([game(0, 8), game(1, 9), game(0, 7, ["B"]), game(0, 7, ["A", "B"])]);
    expect(summary).toMatchObject({ counted: 2, withheld: 2, withheldCards: ["B", "A"], tooManyWithheld: true, range: null });
  });
});

describe("summarizeCardResults", () => {
  const played = (winner: number | null, cards: string[], unsupported: string[] = []) => game(winner, 8, unsupported, cards);

  it("splits cards above and below the deck's own win rate, best and worst first", () => {
    const games = [
      ...Array.from({ length: 5 }, () => played(0, ["Winner", "Always"])),
      ...Array.from({ length: 5 }, () => played(1, ["Loser", "Always"])),
    ];
    // The deck won 5 of 10; Always matches that, so it is neither.
    expect(summarizeCardResults(games)).toEqual({
      best: [{ name: "Winner", played: 5, wins: 5 }],
      worst: [{ name: "Loser", played: 5, wins: 0 }],
    });
  });

  it("ignores draws, left-out games and cards with too few games", () => {
    const games = [
      ...Array.from({ length: 4 }, () => played(0, ["Rare"])),
      played(null, ["Rare"]),
      played(0, ["Rare"], ["Odd Card"]),
      ...Array.from({ length: 5 }, () => played(2, ["Filler"])),
    ];
    expect(summarizeCardResults(games)).toEqual({ best: [], worst: [{ name: "Filler", played: 5, wins: 0 }] });
  });
});
