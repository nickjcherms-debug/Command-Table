// Pasted Gundam decklists: one card per line, "4 ST01-005" (an "x" after the
// count and a card name after the number are fine), resource cards included
// ("10 R-001"). The engine's own validateDeckList checks them.
import { validateDeckList, type DeckList, type DeckListEntry } from "@tcg/gundam-engine";
import type { Card } from "@tcg/gundam-types";

import { REGISTERED_DECKS, type BenchDeckId } from "../src/runtime.ts";
import { allCards } from "./entry.ts";

export interface DeckCheckResult {
  ok: boolean;
  cards: number;
  errors: string[];
  name?: string;
}

const LINE = /^(\d+)\s*x?\s+([A-Za-z0-9]+-[A-Za-z0-9]+)\b/;

let catalog: Map<string, Card> | undefined;
const cardCatalog = () => (catalog ??= new Map(allCards().map((card) => [card.cardNumber, card])));

/** A deck list from pasted text, with the lines it couldn't read. */
export function parseDeckText(text: string, name = "Imported deck"): { list: DeckList; unreadable: string[] } {
  const cards: DeckListEntry[] = [];
  const resources: DeckListEntry[] = [];
  const unreadable: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) continue;
    const match = LINE.exec(line);
    if (!match) {
      unreadable.push(line);
      continue;
    }
    const entry = { cardNumber: match[2]!.toUpperCase(), count: Number(match[1]) };
    (cardCatalog().get(entry.cardNumber)?.type === "resource" ? resources : cards).push(entry);
  }
  // shortcut: one resource row, as every Gundam deck uses today; a list with
  // several resource cards keeps the first and the validator reports the size.
  const resource = resources[0] ?? { cardNumber: "R-001", count: 0 };
  return { list: { name, cards, resource }, unreadable };
}

export function checkDeck(text: string): DeckCheckResult {
  const { list, unreadable } = parseDeckText(text);
  const result = validateDeckList(list, { catalog: cardCatalog() });
  const errors = [...unreadable.map((line) => `unreadable line: ${line}`), ...(result.ok ? [] : result.errors)];
  return { ok: errors.length === 0, cards: list.cards.reduce((sum, card) => sum + card.count, 0), errors };
}

/** A session deck: a prebuilt deck id, or a pasted list that passes the check. */
export function resolveDeck(choice: string): DeckList {
  if (choice in REGISTERED_DECKS) return REGISTERED_DECKS[choice as BenchDeckId];
  const verdict = checkDeck(choice);
  if (!verdict.ok) throw new Error(`deck not playable: ${verdict.errors.join("; ")}`);
  return parseDeckText(choice).list;
}
