import { describe, expect, it } from "vitest";

import { milestones, summarizeMatches } from "../playerStats";
import type { MatchRecordRow } from "../social";

let id = 0;
const row = (outcome: MatchRecordRow["outcome"], opponents: string[], extra: Partial<MatchRecordRow> = {}): MatchRecordRow => ({
  id: String(id++), game: "mtg", format: "Commander", opponents, outcome, ended_at: "2026-12-01T00:00:00Z", ...extra,
});

describe("summarizeMatches", () => {
  it("separates people from the AI and leaves abandoned games out", () => {
    const stats = summarizeMatches([row("won", ["AI", "AI"]), row("lost", ["Ana"]), row("draw", ["Ana", "AI"]), row("left", ["Ben"])]);
    expect(stats.total).toEqual({ won: 1, lost: 1, draw: 1 });
    expect(stats.ai).toEqual({ won: 1, lost: 0, draw: 0 });
    expect(stats.people).toEqual({ won: 0, lost: 1, draw: 1 });
    expect(stats.opponents.map((o) => o.name)).toEqual(["Ana"]);
  });

  it("reads streaks from newest to oldest", () => {
    const stats = summarizeMatches([row("won", ["AI"]), row("lost", ["AI"]), row("won", ["AI"]), row("won", ["AI"]), row("won", ["AI"])]);
    expect([stats.currentStreak, stats.bestStreak]).toEqual([1, 3]);
    expect(summarizeMatches([row("won", ["AI"]), row("won", ["AI"])]).currentStreak).toBe(2);
  });

  it("calls nobody tough before three games", () => {
    const against = (name: string, ...outcomes: ("won" | "lost")[]) => outcomes.map((outcome) => row(outcome, [name]));
    expect(summarizeMatches(against("Ana", "lost", "lost")).toughest).toBeNull();
    const stats = summarizeMatches([...against("Ana", "lost", "lost"), ...against("Ben", "won", "lost", "won"), ...against("Cy", "lost", "lost", "won")]);
    expect(stats.toughest?.name).toBe("Cy");
  });

  it("measures milestones and caps them at their goal", () => {
    const stats = summarizeMatches([row("won", ["Ana"]), row("won", ["Ben"], { game: "digimon", format: "Standard" })]);
    const reached = Object.fromEntries(milestones(stats, { saved: 14, mostGames: 4 }).map((m) => [m.key, `${m.progress}/${m.goal}`]));
    expect(reached).toEqual({
      first_win: "1/1", ten_wins: "2/10", streak: "2/3", sociable: "2/5", formats: "2/3", two_worlds: "2/2", brewer: "10/10", loyal: "4/10",
    });
  });
});
