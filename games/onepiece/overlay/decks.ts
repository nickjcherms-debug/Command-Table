// Decklists as people paste them: "Leader: OP01-001" (or "1xOP01-001" for the
// leader) and "4x OP01-004" / "4xOP01-004" / "4 OP01-004 Usopp" per line. The
// engine's own validateDeckForFormat checks them (Comprehensive Rules 5-1-2).
import { getCard, hasCard, ONE_PIECE_PRECONSTRUCTED_DECKS, validateDeckForFormat, type DeckValidationEntry } from "../../cards/src/index.ts";
import { TEST_DECKS } from "../src/automation/test-decks.ts";
import type { MatchPlayerConfig } from "../src/types.ts";

export interface DeckCheckResult {
  ok: boolean;
  /** Main-deck cards, without the Leader. */
  cards: number;
  leaderId: string | null;
  errors: string[];
}

interface ParsedDeck {
  leaderId: string | null;
  main: DeckValidationEntry[];
  unreadable: string[];
}

const LINE = /^(?:leader\s*:\s*|(\d+)\s*[x×]?\s*)([A-Z]+\d*-\d+)(?:_\w+)?\b/i;

function parseDeckText(text: string): ParsedDeck {
  const main: DeckValidationEntry[] = [];
  const unreadable: string[] = [];
  let leaderId: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) continue;
    const match = LINE.exec(line);
    if (!match) {
      unreadable.push(line);
      continue;
    }
    const cardId = match[2]!.toUpperCase();
    const isLeader = hasCard(cardId) && getCard(cardId).cardType === "leader";
    if (isLeader && leaderId === null && Number(match[1] ?? 1) === 1) leaderId = cardId;
    // A second leader, or several copies, stays in the list so the validator reports it.
    else main.push({ cardId, quantity: Number(match[1] ?? 1) });
  }
  return { leaderId, main, unreadable };
}

export function checkDeck(text: string): DeckCheckResult {
  const { leaderId, main, unreadable } = parseDeckText(text);
  const result = validateDeckForFormat("standard", leaderId ? [{ cardId: leaderId, quantity: 1 }, ...main] : main);
  const errors = [...unreadable.map((line) => `unreadable line: ${line}`), ...result.rules.filter((rule) => !rule.passed).map((rule) => rule.message)];
  return { ok: errors.length === 0, cards: main.reduce((sum, entry) => sum + entry.quantity, 0), leaderId, errors };
}

const expand = (entries: readonly DeckValidationEntry[]) => entries.flatMap(({ cardId, quantity }) => Array.from({ length: quantity }, () => cardId));

const PREBUILT = new Map<string, { name: string; config: MatchPlayerConfig }>([
  ...ONE_PIECE_PRECONSTRUCTED_DECKS.map((deck) => [deck.code, { name: deck.name, config: { leaderCardId: deck.leaderCardId, mainDeck: expand(deck.mainDeck) } }] as const),
  ...Object.entries(TEST_DECKS).map(([id, deck]) => [id, { name: id, config: { leaderCardId: deck.leaderId, mainDeck: deck.mainDeck } }] as const),
]);

/** The ready-made decks a person can pick. */
export function deckChoices(): { id: string; name: string; leaderId: string }[] {
  return [...PREBUILT].map(([id, { name, config }]) => ({ id, name, leaderId: config.leaderCardId }));
}

/** A session deck: a ready-made deck id, or a pasted list that passes the check. */
export function resolveDeck(choice: string): MatchPlayerConfig {
  const prebuilt = PREBUILT.get(choice);
  if (prebuilt) return prebuilt.config;
  const verdict = checkDeck(choice);
  if (!verdict.ok) throw new Error(`deck not playable: ${verdict.errors.join("; ")}`);
  const { leaderId, main } = parseDeckText(choice);
  return { leaderCardId: leaderId!, mainDeck: expand(main) };
}
