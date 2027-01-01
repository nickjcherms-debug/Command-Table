/** The engine's strengths-and-gaps reading (crates/phase-ai/src/deck_report.rs). */

import type { ManaColor } from "../adapter/types";

export const DECK_AREAS = ["lands", "ramp", "card_draw", "interaction", "sweepers", "curve", "commander_timing", "color_balance"] as const;
export type DeckArea = (typeof DECK_AREAS)[number];

const VERDICTS = ["strength", "on_track", "too_low", "too_high"] as const;
export type DeckVerdict = (typeof VERDICTS)[number];

/** A measured value and the range the guide asks for. */
export type DeckMeasure =
  | { unit: "cards"; value: number; low: number; high: number }
  /** Mana value in hundredths. */
  | { unit: "mana_value"; value: number; low: number; high: number }
  /** `value` is null when it doesn't happen in most games. */
  | { unit: "turn"; value: number | null; low: number; high: number }
  /** A colour's share of the sources against its share of the pips, in percent. */
  | { unit: "color_share"; color: ManaColor; value: number; low: number; high: number };

export interface DeckFinding {
  area: DeckArea;
  verdict: DeckVerdict;
  measure: DeckMeasure;
  /** The deck's cards behind a card count. */
  cards: string[];
}

export interface DeckReport {
  findings: DeckFinding[];
  unknown: string[];
}

const isNames = (value: unknown): value is string[] => Array.isArray(value) && value.every((name) => typeof name === "string");

function isFinding(value: unknown): value is DeckFinding {
  const v = value as DeckFinding | null;
  const m = v?.measure;
  return (
    !!v &&
    !!m &&
    DECK_AREAS.includes(v.area) &&
    VERDICTS.includes(v.verdict) &&
    ["cards", "mana_value", "turn", "color_share"].includes(m.unit) &&
    (Number.isInteger(m.value) || (m.unit === "turn" && m.value === null)) &&
    Number.isInteger(m.low) &&
    Number.isInteger(m.high) &&
    (m.unit !== "color_share" || typeof m.color === "string") &&
    isNames(v.cards)
  );
}

export function isDeckReport(value: unknown): value is DeckReport {
  const v = value as DeckReport | null;
  return !!v && Array.isArray(v.findings) && v.findings.every(isFinding) && isNames(v.unknown);
}
