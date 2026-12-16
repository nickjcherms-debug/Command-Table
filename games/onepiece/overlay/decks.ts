// Decks for the Command Table One Piece pages: the engine's verified starter
// decks and test decks, and decks people build (a Leader plus card ids and
// counts). Construction is checked by the engine's own format validator.
import { getAllCards, getCard, hasCard, ONE_PIECE_PRECONSTRUCTED_DECKS, validateDeckForFormat } from "@tcg/op-cards";
import type { MatchPlayerConfig, MatchSeat } from "../src/types.ts";
import { TEST_DECKS } from "../src/automation/test-decks.ts";
import { isPlayable } from "./cards.ts";

export interface CustomDeck {
  name: string;
  leaderId: string;
  cards: { id: string; count: number }[];
}

/** A prebuilt deck id or a custom deck. */
export type DeckSpec = string | CustomDeck;

export interface PrebuiltDeck {
  id: string;
  name: string;
  leaderId: string;
  colors: string[];
}

export interface DeckCheck {
  valid: boolean;
  /** The engine's message for each construction rule the deck breaks. */
  issues: string[];
  unknown: string[];
  /** Cards whose printed effect the engine has no rules for yet. */
  unplayable: string[];
}

const TEST_DECK_NAMES: Record<string, string> = {
  "red-aggro": "Red Aggro (Zoro)",
  "blue-control": "Blue Control",
  "green-midrange": "Green Midrange",
  "purple-ramp": "Purple Ramp",
  "black-removal": "Black Removal",
  "yellow-trigger": "Yellow Trigger",
};

function countList(ids: readonly string[]): { id: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].map(([id, count]) => ({ id, count }));
}

/** Every prebuilt deck: the verified starter decks, then the engine's tuned test decks. */
export const PREBUILT_DECKS: PrebuiltDeck[] = [
  ...ONE_PIECE_PRECONSTRUCTED_DECKS.map((deck) => ({ id: deck.code, name: deck.name, leaderId: deck.leaderCardId, colors: [...deck.colors] })),
  ...Object.entries(TEST_DECKS).map(([id, deck]) => ({ id, name: TEST_DECK_NAMES[id] ?? id, leaderId: deck.leaderId, colors: getCard(deck.leaderId).color.map((c) => c[0]!.toUpperCase() + c.slice(1)) })),
];

/** A prebuilt deck as a custom deck, so people can open it in the builder. */
export function prebuiltAsCustom(id: string): CustomDeck {
  const starter = ONE_PIECE_PRECONSTRUCTED_DECKS.find((deck) => deck.code === id);
  if (starter) return { name: starter.name, leaderId: starter.leaderCardId, cards: starter.mainDeck.map((entry) => ({ id: entry.cardId, count: entry.quantity })) };
  const test = (TEST_DECKS as Record<string, { leaderId: string; mainDeck: string[] }>)[id];
  if (test) return { name: TEST_DECK_NAMES[id] ?? id, leaderId: test.leaderId, cards: countList(test.mainDeck) };
  throw new Error(`Unknown deck: ${id}`);
}

/** A deck as the engine's player config. */
export function deckConfig(spec: DeckSpec, seat: MatchSeat): MatchPlayerConfig {
  const deck = typeof spec === "string" ? prebuiltAsCustom(spec) : spec;
  const unknown = [deck.leaderId, ...deck.cards.map((card) => card.id)].filter((id) => !hasCard(id));
  if (unknown.length) throw new Error(`The engine doesn't know these cards: ${unknown.join(", ")}`);
  return {
    leaderCardId: deck.leaderId,
    mainDeck: deck.cards.flatMap((card) => Array.from({ length: card.count }, () => card.id)),
    donDeckCount: 10,
    playerName: seat === "south" ? "Player 1" : "Player 2",
  };
}

/** The engine's standard-format check, plus cards it can't play yet. */
export function checkDeck(deck: CustomDeck): DeckCheck {
  const entries = [{ cardId: deck.leaderId, quantity: 1 }, ...deck.cards.filter((card) => card.count > 0).map((card) => ({ cardId: card.id, quantity: card.count }))];
  const unknown = entries.map((entry) => entry.cardId).filter((id) => !hasCard(id));
  const result = validateDeckForFormat("standard", entries);
  const unplayable = [deck.leaderId, ...deck.cards.map((card) => card.id)]
    .filter((id) => hasCard(id) && !isPlayable(getCard(id)))
    .map((id) => `${getCard(id).name} (${id})`);
  return {
    valid: result.valid && unknown.length === 0 && unplayable.length === 0,
    issues: result.rules.filter((rule) => !rule.passed).map((rule) => rule.message),
    unknown,
    unplayable,
  };
}

/** A deck list as text: "1x LEADER-ID", then "Nx CARD-ID" lines (the common One Piece list format). */
export function exportDeckText(deck: CustomDeck): string {
  return [`1x ${deck.leaderId}`, ...deck.cards.filter((card) => card.count > 0).map((card) => `${card.count}x ${card.id}`)].join("\n");
}

/** Reads "Nx CARD-ID" lines (the Leader is the line whose card is a Leader). Unknown lines are returned, not guessed. */
export function importDeckText(text: string, name: string): { deck: CustomDeck | null; unknown: string[] } {
  const unknown: string[] = [];
  let leaderId: string | undefined;
  const counts = new Map<string, number>();
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) continue;
    const match = line.match(/^(\d+)\s*x?\s+([A-Za-z0-9]+-\d+[A-Za-z0-9_]*)/i);
    if (!match) {
      unknown.push(line);
      continue;
    }
    const id = match[2]!.toUpperCase();
    if (!hasCard(id)) {
      unknown.push(line);
      continue;
    }
    if (getCard(id).cardType === "leader" && !leaderId) {
      leaderId = id;
      continue;
    }
    counts.set(id, (counts.get(id) ?? 0) + Number.parseInt(match[1]!, 10));
  }
  if (!leaderId) return { deck: null, unknown: ["No Leader line (for example “1x ST01-001”)", ...unknown] };
  return { deck: { name, leaderId, cards: [...counts].map(([id, count]) => ({ id, count })) }, unknown };
}

/** Every card id, for checks. */
export function allCardIds(): string[] {
  return getAllCards().map((card) => card.id);
}

/** What a random deck should be built around; every field is optional. */
export interface RandomDeckOptions {
  /** A card color ("red", "blue"…): the Leader must have it. */
  color?: string;
  /** A trait ("Straw Hat Crew"…): the Leader and as many cards as possible share it. */
  trait?: string;
  seed: string;
}

/** The colors and the traits common enough to build a random deck around. */
export function randomDeckThemes(): { colors: string[]; traits: string[] } {
  const playable = getAllCards().filter((card) => isPlayable(card));
  const colors = [...new Set(playable.flatMap((card) => [...card.color]))].filter((color) => color !== "colorless").sort();
  const traitCounts = new Map<string, number>();
  for (const card of playable) {
    if (card.cardType === "don") continue;
    for (const trait of card.traits ?? []) traitCounts.set(trait, (traitCounts.get(trait) ?? 0) + 1);
  }
  const leaderTraits = new Set(playable.filter((card) => card.cardType === "leader").flatMap((card) => [...(card.traits ?? [])]));
  const traits = [...traitCounts]
    .filter(([trait, count]) => count >= 25 && leaderTraits.has(trait))
    .sort((a, b) => b[1] - a[1])
    .map(([trait]) => trait);
  return { colors, traits };
}

/** Small seeded random number source (mulberry32 over a string hash). */
function seeded(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], random: () => number): T | undefined {
  return items.length ? items[Math.floor(random() * items.length)] : undefined;
}

/** `count` different items, preferring those `prefer` accepts. */
function pickDistinct<T>(items: readonly T[], count: number, random: () => number, prefer: (item: T) => boolean): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  const ordered = [...shuffled.filter(prefer), ...shuffled.filter((item) => !prefer(item))];
  return ordered.slice(0, count);
}

/**
 * A random 50-card deck of cards the engine can play: a Leader (of the chosen
 * color or trait, if any), then cards sharing its colors on a curve of cheap,
 * middle and expensive Characters plus Events and a Stage. Each roll is checked
 * by the engine's deck validator; a roll that fails is rerolled.
 */
export function randomDeck(options: RandomDeckOptions): { deck: CustomDeck; check: DeckCheck } {
  const all = getAllCards().filter((card) => isPlayable(card));
  const hasTrait = (card: (typeof all)[number]) => (options.trait ? (card.traits ?? []).includes(options.trait) : false);
  const leaders = all.filter(
    (card) =>
      card.cardType === "leader" &&
      !(card as { designatedEventsOnly?: boolean }).designatedEventsOnly &&
      (!options.color || card.color.includes(options.color as never)) &&
      (!options.trait || hasTrait(card)),
  );
  if (leaders.length === 0) throw new Error("No playable Leader matches that choice");
  let last: { deck: CustomDeck; check: DeckCheck } | undefined;
  for (let attempt = 0; attempt < 30; attempt++) {
    const random = seeded(`${options.seed}:${attempt}`);
    const leader = pick(leaders, random)!;
    const pool = all.filter((card) => card.cardType !== "leader" && card.cardType !== "don" && card.color.some((color) => leader.color.includes(color)));
    const cost = (card: (typeof all)[number]) => (card as { cost?: number }).cost ?? 0;
    const characters = pool.filter((card) => card.cardType === "character");
    const events = pool.filter((card) => card.cardType === "event");
    const stages = pool.filter((card) => card.cardType === "stage");
    const prefer = options.trait ? hasTrait : () => true;
    // 12 cards at 4 copies and one at 2 copies make 50.
    const fours = [
      ...pickDistinct(characters.filter((card) => cost(card) <= 2), 4, random, prefer),
      ...pickDistinct(characters.filter((card) => cost(card) >= 3 && cost(card) <= 4), 4, random, prefer),
      ...pickDistinct(characters.filter((card) => cost(card) >= 5), 2, random, prefer),
      ...pickDistinct(events, 2, random, prefer),
    ];
    const used = new Set(fours.map((card) => card.id));
    const twos = pickDistinct(stages.length ? stages : pool.filter((card) => !used.has(card.id)), 1, random, prefer);
    const filler = pickDistinct(pool.filter((card) => !used.has(card.id) && !twos.includes(card)), 13, random, prefer);
    const chosen = [...fours, ...filler].filter((card, i, list) => list.findIndex((each) => each.id === card.id) === i).slice(0, 12);
    const deck: CustomDeck = {
      name: `Random ${leader.name}`,
      leaderId: leader.id,
      cards: [...chosen.map((card) => ({ id: card.id, count: 4 })), ...twos.map((card) => ({ id: card.id, count: 2 }))],
    };
    const check = checkDeck(deck);
    last = { deck, check };
    if (check.valid) return last;
  }
  return last!;
}
