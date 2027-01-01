import type { DeckLabRecord, DeckMeta, DeckRecord, ResultTally } from "../constants/storage";
import { buildBracketDeckKey } from "../hooks/bracketDeckKey";
import { UNDECLARED_COMBO } from "../types/bracket";
import type { ParsedDeck } from "./deckParser";
import { commanderNames } from "./deckParser";

/** Win rates below this many games say too little to rank a deck by. */
export const MIN_GAMES_TO_RANK = 5;

export const gamesIn = (tally: ResultTally): number => tally.wins + tally.losses + tally.draws;

export const winShare = (tally: ResultTally): number | null => (gamesIn(tally) ? tally.wins / gamesIn(tally) : null);

/** Changes whenever the deck's cards do, so results of an older list aren't mixed with a new one (FNV-1a). */
export function deckVersion(deck: ParsedDeck): string {
  let hash = 0x811c9dc5;
  for (const char of buildBracketDeckKey(commanderNames(deck.commander), deck, null, UNDECLARED_COMBO)) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** The saved AI-only results, or null when the deck has changed since. */
export const currentLabRecord = (meta: DeckMeta | null, deck: ParsedDeck): DeckLabRecord | null =>
  meta?.lab && meta.lab.version === deckVersion(deck) ? meta.lab : null;

export interface DeckStanding {
  name: string;
  record: DeckRecord;
}

export interface LibraryStats extends ResultTally {
  games: number;
  decksPlayed: number;
  mostPlayed: DeckStanding | null;
  /** Highest win rate among decks with at least {@link MIN_GAMES_TO_RANK} games. */
  best: DeckStanding | null;
}

/** Finished-game totals over a set of saved decks; null before any game. */
export function libraryStats(names: readonly string[], metaOf: (name: string) => DeckMeta | null): LibraryStats | null {
  const played = names.flatMap((name): DeckStanding[] => {
    const record = metaOf(name)?.record;
    return record && gamesIn(record) > 0 ? [{ name, record }] : [];
  });
  if (played.length === 0) return null;
  const sum = (key: keyof ResultTally) => played.reduce((total, { record }) => total + record[key], 0);
  const top = (ranked: DeckStanding[], score: (d: DeckStanding) => number) =>
    ranked.reduce<DeckStanding | null>((a, b) => (a === null || score(b) > score(a) ? b : a), null);
  const totals = { wins: sum("wins"), losses: sum("losses"), draws: sum("draws") };
  const games = (d: DeckStanding) => gamesIn(d.record);
  return {
    ...totals,
    games: gamesIn(totals),
    decksPlayed: played.length,
    mostPlayed: top(played, games),
    // More games break a tie between equal win rates.
    best: top(played.filter((d) => games(d) >= MIN_GAMES_TO_RANK), (d) => winShare(d.record)! + games(d) / 1e9),
  };
}
