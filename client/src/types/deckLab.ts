/** Engine readings for the Deck Lab (crates/phase-ai/src/deck_lab.rs). */

import type { TokenPreset } from "../services/engineRuntime";

/** Five numbers in WUBRG order. */
export type Wubrg = [number, number, number, number, number];

export interface ColorSources {
  /** Cards that can produce each colour, per copy. */
  sources: Wubrg;
  /** Coloured pips in the deck's mana costs, per colour. */
  pips: Wubrg;
  unknown: string[];
}

export interface GoldfishRates {
  games: number;
  /** Shares of games, 0 to 1. */
  mulligan_rate: number;
  /** Index t: commander cast by turn t + 1. */
  commander_by_turn: number[];
  median_commander_turn: number | null;
  four_lands_by_turn_four: number;
  two_or_fewer_lands_on_turn_three: number;
}

/** The engine's solitaire model of a commander deck: no opponents. */
export interface Goldfish {
  library: number;
  lands: number;
  ramp: number;
  commander_mana_value: number;
  unknown: string[];
  rates: GoldfishRates;
}

export interface PodGame {
  /** The winning seat (0 is the deck under test), or null for a draw or a capped game. */
  winner: number | null;
  /** Turns taken by all players together. */
  turns: number;
  /** Times round the table. */
  rounds: number;
  /** Cards that reached an effect the engine can't perform; such a game doesn't count. */
  unsupported_cards: string[];
  /** The tested deck's nonbasic cards it cast or played as a land, once each. */
  cards_played: string[];
}

/** A token the deck can make, and the deck's cards that make it. */
export interface DeckToken {
  token: TokenPreset;
  made_by: string[];
}

/** A played game and the seed that replays it against the same four decks. */
export interface PodBatchGame extends PodGame {
  seed: number;
}

const isWubrg = (value: unknown): value is Wubrg =>
  Array.isArray(value) && value.length === 5 && value.every((n) => Number.isInteger(n) && n >= 0);

const isNames = (value: unknown): value is string[] => Array.isArray(value) && value.every((name) => typeof name === "string");

export function isColorSources(value: unknown): value is ColorSources {
  const v = value as ColorSources | null;
  return !!v && isWubrg(v.sources) && isWubrg(v.pips) && Array.isArray(v.unknown) && v.unknown.every((name) => typeof name === "string");
}

const isShare = (n: unknown): n is number => typeof n === "number" && n >= 0 && n <= 1;

export function isGoldfish(value: unknown): value is Goldfish {
  const v = value as Goldfish | null;
  const r = v?.rates;
  return (
    !!v &&
    !!r &&
    [v.library, v.lands, v.ramp, v.commander_mana_value, r.games].every(Number.isInteger) &&
    Array.isArray(v.unknown) &&
    [r.mulligan_rate, r.four_lands_by_turn_four, r.two_or_fewer_lands_on_turn_three].every(isShare) &&
    Array.isArray(r.commander_by_turn) &&
    r.commander_by_turn.every(isShare) &&
    (r.median_commander_turn === null || Number.isInteger(r.median_commander_turn))
  );
}

export function isPodGame(value: unknown): value is PodGame {
  const v = value as PodGame | null;
  return (
    !!v &&
    (v.winner === null || Number.isInteger(v.winner)) &&
    Number.isInteger(v.turns) &&
    Number.isInteger(v.rounds) &&
    isNames(v.unsupported_cards) &&
    isNames(v.cards_played)
  );
}

export function isDeckTokens(value: unknown): value is DeckToken[] {
  return (
    Array.isArray(value) &&
    value.every((entry: DeckToken | null) => typeof entry?.token?.body?.display_name === "string" && isNames(entry.made_by))
  );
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
