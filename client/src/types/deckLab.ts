/** Engine readings for the Deck Lab (crates/phase-ai/src/deck_lab.rs). */

/** Five numbers in WUBRG order. */
export type Wubrg = [number, number, number, number, number];

export interface ColorSources {
  /** Cards that can produce each colour, per copy. */
  sources: Wubrg;
  /** Coloured pips in the deck's mana costs, per colour. */
  pips: Wubrg;
  unknown: string[];
}

export interface PodGame {
  /** The winning seat (0 is the deck under test), or null for a draw or a capped game. */
  winner: number | null;
  turns: number;
}

const isWubrg = (value: unknown): value is Wubrg =>
  Array.isArray(value) && value.length === 5 && value.every((n) => Number.isInteger(n) && n >= 0);

export function isColorSources(value: unknown): value is ColorSources {
  const v = value as ColorSources | null;
  return !!v && isWubrg(v.sources) && isWubrg(v.pips) && Array.isArray(v.unknown) && v.unknown.every((name) => typeof name === "string");
}

export function isPodGame(value: unknown): value is PodGame {
  const v = value as PodGame | null;
  return !!v && (v.winner === null || Number.isInteger(v.winner)) && Number.isInteger(v.turns);
}

/** One AI pod game: every seat is an AI, seat 0 plays the deck under test. */
export interface AiPodGameRequest {
  deck_list: import("../adapter/types").ReplayDeckList;
  players: number;
  seed: number;
  /** An engine `AiDifficulty` name, e.g. "Medium". */
  difficulty: string;
  /** Stop after this many AI actions; the game then counts as no result. */
  action_cap: number;
}
