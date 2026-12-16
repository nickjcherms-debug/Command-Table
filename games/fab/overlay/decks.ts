// Decks for the Command Table Flesh and Blood pages: the prebuilt tournament
// decks and decks people build. A custom deck is a hero plus card ids and
// counts; it becomes the same text fixture the engine's own decks use, so it is
// resolved, validated and seated by the engine's own code.
import { getFabCardCategory } from "@tcg/flesh-and-blood-types";
import { fleshAndBloodDeckCardLibrary } from "../../cards/src/deck-library.ts";
import {
  FAB_DECK_TEXT_FIXTURES,
  getFabDeckTextFixture,
  type FabDeckTextFixture,
} from "../src/automation/deck-text-fixtures.ts";
import { createFabTournamentTextFixture } from "../src/automation/deck-text-fixture-factory.ts";
import type { FabHeroClass } from "../src/automation/deck-catalog-model.ts";
import {
  parseFabDeckTextLine,
  resolveCatalogCardByName,
  resolveFabDeckTextFixture,
  type FabDeckCardRecord,
  type ResolvedFabDeckSeat,
} from "../src/automation/resolve-text-deck.ts";
import { validateFabDeckTextFixture } from "../src/automation/validate-text-deck.ts";

export type FabFormat = "classic-constructed" | "silver-age";

export interface DeckCard {
  /** Canonical card id (the id in fab-cards.json). */
  id: string;
  count: number;
}

/** A deck someone built: a hero plus every arena and main-deck card. */
export interface CustomDeck {
  name: string;
  format: FabFormat;
  heroId: string;
  cards: DeckCard[];
}

/** Either a prebuilt deck by id or a custom deck. */
export type DeckSpec = string | CustomDeck;

export interface DeckCheck {
  valid: boolean;
  /** Engine messages for every construction rule the deck breaks. */
  issues: string[];
  /** Cards the engine does not know. */
  unresolved: string[];
  /** Cards in the deck the engine has no rules for. */
  unplayable: string[];
}

const PITCH_NAME: Record<number, string> = { 1: "red", 2: "yellow", 3: "blue" };

let byId: Map<string, FabDeckCardRecord> | undefined;
function record(id: string): FabDeckCardRecord | undefined {
  byId ??= new Map(fleshAndBloodDeckCardLibrary.map((card) => [card.canonicalId, card]));
  return byId.get(id);
}

const HERO_CLASSES: readonly FabHeroClass[] = [
  "adjudicator", "assassin", "brute", "elemental", "guardian", "illusionist", "lightning", "mechanologist",
  "merchant", "necromancer", "ninja", "pirate", "ranger", "runeblade", "shapeshifter", "warrior", "wizard",
];

/** The hero's class from its type line (only used for the fixture's catalog tags). */
function heroClassOf(hero: FabDeckCardRecord | undefined): FabHeroClass {
  const words = hero ? [...hero.runtime.base.typeBox.types, ...hero.runtime.base.typeBox.subtypes].map((w) => w.toLowerCase()) : [];
  return HERO_CLASSES.find((cls) => words.includes(cls)) ?? "warrior";
}

function line(card: FabDeckCardRecord, count: number): string {
  const pitch = card.runtime.base.numeric.pitch;
  const color = typeof pitch === "number" ? PITCH_NAME[pitch] : undefined;
  return `${count}x ${card.name}${color ? ` (${color})` : ""}`;
}

/** A custom deck as the engine's text fixture. Unknown ids are reported, not dropped silently. */
export function customFixture(deck: CustomDeck): { fixture: FabDeckTextFixture; unknown: string[] } {
  const unknown: string[] = [];
  const hero = record(deck.heroId);
  if (!hero) unknown.push(deck.heroId);
  const arena: string[] = [];
  const main: string[] = [];
  for (const { id, count } of deck.cards) {
    if (count <= 0) continue;
    const card = record(id);
    if (!card) {
      unknown.push(id);
      continue;
    }
    const category = getFabCardCategory(card.runtime.base.typeBox);
    (category === "arena" ? arena : main).push(line(card, count));
  }
  const fixture = createFabTournamentTextFixture({
    id: `custom:${deck.name}`,
    name: deck.name,
    description: deck.name,
    format: deck.format,
    hero: hero?.name ?? deck.heroId,
    heroClass: heroClassOf(hero),
    arena: arena.join("\n"),
    mainDeck: main.join("\n"),
  });
  return { fixture, unknown };
}

function fixtureFor(spec: DeckSpec): FabDeckTextFixture {
  if (typeof spec === "string") {
    const fixture = getFabDeckTextFixture(spec);
    if (!fixture) throw new Error(`Unknown deck: ${spec}`);
    return fixture;
  }
  const { fixture, unknown } = customFixture(spec);
  if (unknown.length) throw new Error(`The engine doesn't know these cards: ${unknown.join(", ")}`);
  return fixture;
}

/** Seats a deck for a match (shuffled from `seed`). */
export function seatDeck(spec: DeckSpec, seed: string): ResolvedFabDeckSeat {
  return resolveFabDeckTextFixture(fleshAndBloodDeckCardLibrary, fixtureFor(spec), seed);
}

/** The engine's construction check for a deck, plus the cards it can't play yet. */
export function checkDeck(deck: CustomDeck, playable: ReadonlySet<string>): DeckCheck {
  const { fixture, unknown } = customFixture(deck);
  const result = validateFabDeckTextFixture(fleshAndBloodDeckCardLibrary, fixture);
  const unplayable = deck.cards.filter((card) => card.count > 0 && !playable.has(card.id)).map((card) => record(card.id)?.name ?? card.id);
  if (!playable.has(deck.heroId)) unplayable.unshift(record(deck.heroId)?.name ?? deck.heroId);
  return {
    valid: result.valid && unknown.length === 0 && unplayable.length === 0,
    issues: result.issues.map((issue) => issue.message),
    unresolved: [...unknown, ...result.unresolved],
    unplayable,
  };
}

/** A prebuilt deck's cards as a custom deck, so people can open it in the builder. */
export function prebuiltAsCustom(deckId: string): CustomDeck {
  const fixture = getFabDeckTextFixture(deckId);
  if (!fixture) throw new Error(`Unknown deck: ${deckId}`);
  const hero = resolveCatalogCardByName(fleshAndBloodDeckCardLibrary, fixture.hero);
  if (!hero) throw new Error(`Unknown hero: ${fixture.hero}`);
  const counts = new Map<string, number>();
  for (const blob of [fixture.arena, fixture.mainDeck]) {
    for (const text of blob.split("\n")) {
      const parsed = parseFabDeckTextLine(text);
      if (!parsed) continue;
      const card = resolveCatalogCardByName(fleshAndBloodDeckCardLibrary, parsed.name, parsed.pitch);
      if (card) counts.set(card.canonicalId, (counts.get(card.canonicalId) ?? 0) + parsed.count);
    }
  }
  return {
    name: fixture.name,
    format: fixture.format,
    heroId: hero.canonicalId,
    cards: [...counts].map(([id, count]) => ({ id, count })),
  };
}

/**
 * A deck list as FaBrary-style text ("1x Hero", then "Nx Name (red)" lines).
 * The same format imports back with `importDeckText`.
 */
export function exportDeckText(deck: CustomDeck): string {
  return customFixture(deck).fixture.cards;
}

/** Reads FaBrary-style text: the hero line, then card lines. Unknown lines are returned, not guessed. */
export function importDeckText(text: string, name: string, format: FabFormat): { deck: CustomDeck | null; unknown: string[] } {
  const unknown: string[] = [];
  let heroId: string | undefined;
  const counts = new Map<string, number>();
  for (const raw of text.split("\n")) {
    const parsed = parseFabDeckTextLine(raw);
    if (!parsed) continue;
    const card = resolveCatalogCardByName(fleshAndBloodDeckCardLibrary, parsed.name, parsed.pitch);
    if (!card) {
      unknown.push(raw.trim());
      continue;
    }
    if (!heroId && getFabCardCategory(card.runtime.base.typeBox) === "hero") {
      heroId = card.canonicalId;
      continue;
    }
    counts.set(card.canonicalId, (counts.get(card.canonicalId) ?? 0) + parsed.count);
  }
  if (!heroId) return { deck: null, unknown: ["No hero line (for example “1x Rhinar, Reckless Rampage”)", ...unknown] };
  return { deck: { name, format, heroId, cards: [...counts].map(([id, count]) => ({ id, count })) }, unknown };
}

/** Every prebuilt deck id, for checks. */
export const PREBUILT_DECK_IDS: string[] = FAB_DECK_TEXT_FIXTURES.map((deck) => deck.id);
