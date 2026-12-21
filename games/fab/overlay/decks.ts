// Pasted Flesh and Blood decklists, as FaBrary and most deck sites export them:
// "3x Card Name (red)" lines, plus "Hero: Name" (or the hero as a 1x line) and
// an optional "Format: Silver Age". Each line is sorted into hero, arena and
// main deck by the card's own type, so section headers don't matter. The
// engine's construction validator checks the result.
import { getFabCardCategory } from "@tcg/flesh-and-blood-types";

import { fleshAndBloodDeckCardLibrary } from "../../cards/src/deck-library.ts";
import type { FabDeckTextFixture } from "../src/automation/deck-text-fixture-factory.ts";
import { parseFabDeckTextLine, resolveCatalogCardByName, resolveFabDeckTextFixture, resolveSafeFabDeckSelection } from "../src/automation/resolve-text-deck.ts";
import { validateFabDeckTextFixture } from "../src/automation/validate-text-deck.ts";

export interface DeckCheckResult {
  ok: boolean;
  cards: number;
  errors: string[];
  name?: string;
}

const HERO = /^hero\s*:\s*(.+)$/i;
const FORMAT = /^format\s*:\s*(.+)$/i;
const NAME = /^(?:name|deck)\s*:\s*(.+)$/i;

/** Whether a session deck value is a pasted list rather than a prebuilt deck id. */
export const isDeckText = (value: string) => value.includes("\n");

/** The engine's text-deck shape from a pasted list, with lines no card matched. */
export function parseDeckText(text: string): { fixture: FabDeckTextFixture; unreadable: string[]; cards: number } {
  let hero = "";
  let name = "Imported deck";
  let format: FabDeckTextFixture["format"] = "classic-constructed";
  const arena: string[] = [];
  const main: string[] = [];
  const unreadable: string[] = [];
  let cards = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const meta = (pattern: RegExp) => pattern.exec(line)?.[1]?.trim();
    if (meta(HERO)) hero = meta(HERO)!;
    else if (meta(FORMAT)) format = /silver/i.test(meta(FORMAT)!) ? "silver-age" : "classic-constructed";
    else if (meta(NAME)) name = meta(NAME)!.slice(0, 80);
    else {
      const parsed = parseFabDeckTextLine(line);
      if (!parsed) continue; // headers, blank lines and comments
      const record = resolveCatalogCardByName(fleshAndBloodDeckCardLibrary, parsed.name, parsed.pitch);
      const category = record && getFabCardCategory(record.runtime.base.typeBox);
      if (category === "hero") hero ||= parsed.name;
      else if (category === "arena") arena.push(line);
      else if (category === "deck") {
        main.push(line);
        cards += parsed.count;
      } else unreadable.push(line);
    }
  }
  // The engine only reads id, name, format, hero, arena and mainDeck from a text deck.
  const fixture = { id: "imported", name, format, hero, arena: arena.join("\n"), mainDeck: main.join("\n") } as FabDeckTextFixture;
  return { fixture, unreadable, cards };
}

export function checkDeck(text: string): DeckCheckResult {
  const { fixture, unreadable, cards } = parseDeckText(text);
  if (!fixture.hero) return { ok: false, cards, errors: ["no hero: add a 'Hero: Name' line"], name: fixture.name };
  const result = validateFabDeckTextFixture(fleshAndBloodDeckCardLibrary, fixture);
  const errors = [
    ...unreadable.map((line) => `unknown card: ${line}`),
    ...result.unresolved.map((card) => `unknown card: ${card}`),
    ...result.issues.map((issue) => issue.message),
  ];
  return { ok: errors.length === 0, cards, errors, name: fixture.name };
}

/** A seat's deck: a prebuilt deck id, or a pasted list that passes the check. */
export function resolveSeatDeck(value: string, seed: string) {
  if (!isDeckText(value)) return resolveSafeFabDeckSelection(fleshAndBloodDeckCardLibrary, value, seed);
  const verdict = checkDeck(value);
  if (!verdict.ok) throw new Error(`deck not playable: ${verdict.errors.join("; ")}`);
  return resolveFabDeckTextFixture(fleshAndBloodDeckCardLibrary, parseDeckText(value).fixture, seed);
}
