import { describe, expect, it } from "vitest";

import { summarizePodGames, wilsonInterval } from "../winRate";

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

describe("summarizePodGames", () => {
  it("counts wins for seat 0 among finished games and sets capped games apart", () => {
    const summary = summarizePodGames([
      { winner: 0, turns: 8 },
      { winner: 2, turns: 10 },
      { winner: null, turns: 30 },
      { winner: 0, turns: 6 },
    ]);
    expect(summary).toMatchObject({ played: 4, finished: 3, wins: 2, noResult: 1, averageTurns: 8 });
    expect(summary.range).toEqual(wilsonInterval(2, 3));
  });
});
