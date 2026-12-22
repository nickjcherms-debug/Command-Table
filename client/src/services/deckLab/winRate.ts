import type { PodGame } from "../../types/deckLab";

const Z_95 = 1.96;

/** 95% Wilson score range for `wins` out of `games`; null with no games. */
export function wilsonInterval(wins: number, games: number): [number, number] | null {
  if (games === 0) return null;
  const p = wins / games;
  const z2 = Z_95 * Z_95;
  const centre = p + z2 / (2 * games);
  const margin = Z_95 * Math.sqrt((p * (1 - p)) / games + z2 / (4 * games * games));
  const scale = 1 + z2 / games;
  return [Math.max(0, (centre - margin) / scale), Math.min(1, (centre + margin) / scale)];
}

export interface PodSummary {
  played: number;
  /** Games with a winner; capped games and draws are left out. */
  finished: number;
  /** Games won by seat 0, the deck under test. */
  wins: number;
  noResult: number;
  /** Mean length of finished games, or null before one finishes. */
  averageTurns: number | null;
  range: [number, number] | null;
}

export function summarizePodGames(games: readonly PodGame[]): PodSummary {
  const finished = games.filter((game) => game.winner !== null);
  const wins = finished.filter((game) => game.winner === 0).length;
  return {
    played: games.length,
    finished: finished.length,
    wins,
    noResult: games.length - finished.length,
    averageTurns: finished.length ? finished.reduce((sum, game) => sum + game.turns, 0) / finished.length : null,
    range: wilsonInterval(wins, finished.length),
  };
}
