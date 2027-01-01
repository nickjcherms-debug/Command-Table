import type { DeckLabRecord } from "../../constants/storage";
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

/** Above this share of left-out games, the games that remain say too little to show a win rate. */
const MAX_WITHHELD_SHARE = 0.1;

const isTooManyWithheld = (withheld: number, played: number) => withheld > played * MAX_WITHHELD_SHARE;

/** The likely win rate of a deck's saved AI-only games; null when they say too little. */
export function labWinRange({ wins, counted, withheld, played }: DeckLabRecord): [number, number] | null {
  return isTooManyWithheld(withheld, played) ? null : wilsonInterval(wins, counted);
}

/** One win in four is an even share of a four-player pod. */
const FAIR_SHARE = 0.25;

/** Whether the saved games put the deck clearly above or below a fair share, chance allowed for. */
export function fairShareVerdict(record: DeckLabRecord): "above" | "below" | null {
  const range = labWinRange(record);
  if (!range) return null;
  return range[0] > FAIR_SHARE ? "above" : range[1] < FAIR_SHARE ? "below" : null;
}

export interface PodSummary {
  played: number;
  /** Games with a winner that reached no unsupported card: the only ones a rate is built from. */
  counted: number;
  /** Counted games won by seat 0, the deck under test. */
  wins: number;
  /** Games left out because a card reached an effect the engine can't perform. */
  withheld: number;
  /** Cards that caused a game to be left out, most often first. */
  withheldCards: string[];
  /** Draws and games stopped at the action cap. */
  noResult: number;
  /** Mean rounds of counted games, or null before one counts. */
  averageRounds: number | null;
  /** Null before a game counts, and when too many games were left out. */
  range: [number, number] | null;
  tooManyWithheld: boolean;
}

/** A card needs this many counted games before its record is shown. */
export const MIN_GAMES_PER_CARD = 5;

/** One deck card's record over the counted games it was played in. */
export interface CardResult {
  name: string;
  played: number;
  wins: number;
}

export interface CardResults {
  /** Won a larger share than the deck as a whole, best first. */
  best: CardResult[];
  /** Won a smaller share than the deck as a whole, worst first. */
  worst: CardResult[];
}

/** The cards that did best and worst when played, out of the games the win rate counts. */
export function summarizeCardResults(games: readonly PodGame[], limit = 5): CardResults {
  const counted = games.filter((game) => game.winner !== null && game.unsupported_cards.length === 0);
  const results = new Map<string, CardResult>();
  for (const game of counted) {
    for (const name of game.cards_played) {
      const result = results.get(name) ?? { name, played: 0, wins: 0 };
      results.set(name, { name, played: result.played + 1, wins: result.wins + (game.winner === 0 ? 1 : 0) });
    }
  }
  const deckRate = counted.length ? counted.filter((game) => game.winner === 0).length / counted.length : 0;
  const rate = (result: CardResult) => result.wins / result.played;
  const ranked = [...results.values()]
    .filter((result) => result.played >= MIN_GAMES_PER_CARD)
    .sort((a, b) => rate(b) - rate(a) || b.played - a.played || a.name.localeCompare(b.name));
  return {
    best: ranked.filter((result) => rate(result) > deckRate).slice(0, limit),
    worst: ranked
      .filter((result) => rate(result) < deckRate)
      .sort((a, b) => rate(a) - rate(b) || b.played - a.played || a.name.localeCompare(b.name))
      .slice(0, limit),
  };
}

export function summarizePodGames(games: readonly PodGame[]): PodSummary {
  const supported = games.filter((game) => game.unsupported_cards.length === 0);
  const counted = supported.filter((game) => game.winner !== null);
  const wins = counted.filter((game) => game.winner === 0).length;
  const withheld = games.length - supported.length;
  const tooManyWithheld = isTooManyWithheld(withheld, games.length);
  const timesSeen = new Map<string, number>();
  for (const name of games.flatMap((game) => game.unsupported_cards)) timesSeen.set(name, (timesSeen.get(name) ?? 0) + 1);
  return {
    played: games.length,
    counted: counted.length,
    wins,
    withheld,
    withheldCards: [...timesSeen].sort((a, b) => b[1] - a[1]).map(([name]) => name),
    noResult: supported.length - counted.length,
    averageRounds: counted.length ? counted.reduce((sum, game) => sum + game.rounds, 0) / counted.length : null,
    range: tooManyWithheld ? null : wilsonInterval(wins, counted.length),
    tooManyWithheld,
  };
}
