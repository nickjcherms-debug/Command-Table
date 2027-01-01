import type { MatchRecordRow } from "./social";

/** A member's own statistics from their match history (kept 90 days). */

/** The name `matchHistory.ts` records for a computer opponent. */
const AI_OPPONENT = "AI";
/** One game against somebody says nothing about who is hard to beat. */
const MIN_GAMES_AGAINST = 3;

export interface Tally {
  won: number;
  lost: number;
  draw: number;
}

export const played = (tally: Tally): number => tally.won + tally.lost + tally.draw;
export const winRate = (tally: Tally): number | null => (played(tally) ? tally.won / played(tally) : null);

export interface Named {
  name: string;
  tally: Tally;
}

export interface PlayerStats {
  total: Tally;
  ai: Tally;
  people: Tally;
  /** Most played first. `name` is the game's key. */
  games: Named[];
  formats: Named[];
  /** People met at a table, most games first. */
  opponents: Named[];
  /** The person, met at least three times, in whose games the member wins the smallest share. */
  toughest: Named | null;
  currentStreak: number;
  bestStreak: number;
}

const empty = (): Tally => ({ won: 0, lost: 0, draw: 0 });

function grouped(rows: readonly MatchRecordRow[], keysOf: (row: MatchRecordRow) => readonly string[]): Named[] {
  const tallies = new Map<string, Tally>();
  for (const row of rows) {
    if (row.outcome === "left") continue;
    for (const key of new Set(keysOf(row))) {
      const tally = tallies.get(key) ?? empty();
      tally[row.outcome] += 1;
      tallies.set(key, tally);
    }
  }
  return [...tallies]
    .map(([name, tally]) => ({ name, tally }))
    .sort((a, b) => played(b.tally) - played(a.tally) || a.name.localeCompare(b.name));
}

const people = (row: MatchRecordRow) => row.opponents.filter((name) => name !== AI_OPPONENT);

/** `rows` newest first, as the database returns them. Games the member left don't count. */
export function summarizeMatches(rows: readonly MatchRecordRow[]): PlayerStats {
  const counted = rows.filter((row) => row.outcome !== "left");
  const tallyOf = (subset: readonly MatchRecordRow[]) => grouped(subset, () => ["all"])[0]?.tally ?? empty();
  const opponents = grouped(counted, people);
  const regulars = opponents.filter(({ tally }) => played(tally) >= MIN_GAMES_AGAINST);
  let bestStreak = 0;
  let run = 0;
  for (const row of counted) {
    run = row.outcome === "won" ? run + 1 : 0;
    bestStreak = Math.max(bestStreak, run);
  }
  const firstNotWon = counted.findIndex((row) => row.outcome !== "won");
  return {
    total: tallyOf(counted),
    ai: tallyOf(counted.filter((row) => row.opponents.length > 0 && people(row).length === 0)),
    people: tallyOf(counted.filter((row) => people(row).length > 0)),
    games: grouped(counted, (row) => [row.game]),
    formats: grouped(counted, (row) => [row.format]),
    opponents,
    toughest: regulars.reduce<Named | null>((a, b) => (a && winRate(a.tally)! <= winRate(b.tally)! ? a : b), null),
    currentStreak: firstNotWon === -1 ? counted.length : firstNotWon,
    bestStreak,
  };
}

export const MILESTONES = ["first_win", "ten_wins", "streak", "sociable", "formats", "two_worlds", "brewer", "loyal"] as const;
export type MilestoneKey = (typeof MILESTONES)[number];

export interface Milestone {
  key: MilestoneKey;
  progress: number;
  goal: number;
}

/** What the member has reached, worked out from what is stored now rather than awarded once. */
export function milestones(stats: PlayerStats, decks: { saved: number; mostGames: number }): Milestone[] {
  const reached: Record<MilestoneKey, [number, number]> = {
    first_win: [stats.total.won, 1],
    ten_wins: [stats.total.won, 10],
    streak: [stats.bestStreak, 3],
    sociable: [stats.opponents.length, 5],
    formats: [stats.formats.length, 3],
    two_worlds: [stats.games.length, 2],
    brewer: [decks.saved, 10],
    loyal: [decks.mostGames, 10],
  };
  return MILESTONES.map((key) => ({ key, progress: Math.min(...reached[key]), goal: reached[key][1] }));
}
