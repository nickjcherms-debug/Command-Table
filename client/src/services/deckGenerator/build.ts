import type { ParsedDeck } from "../deckParser";
import { FLAG, ROLE, THEME, TYPE, type PoolCard } from "./pool";
import { commanderTheme, hasTheme, matchesTheme, NO_THEME, withinBudget, type DeckStyle, type Theme } from "./themes";

export type TargetBracket = 1 | 2 | 3 | 4;

export interface RolledDeck {
  commander: string;
  /** The 99, singleton except basic lands. */
  cards: { name: string; count: number }[];
}

interface Limits {
  gameChangers: [min: number, max: number];
  tutors: number;
  extraTurns: number;
  landDenial: number;
}

/** How each bracket biases the first build. The engine's estimate decides the fit (fit.ts). */
const LIMITS: Record<TargetBracket, Limits> = {
  1: { gameChangers: [0, 0], tutors: 0, extraTurns: 0, landDenial: 0 },
  2: { gameChangers: [0, 0], tutors: 2, extraTurns: 0, landDenial: 0 },
  3: { gameChangers: [0, 3], tutors: 4, extraTurns: 1, landDenial: 0 },
  // Bracket 4 stops at six Game Changers and bars mass land denial (Commander Brackets update, 2026-12-14).
  4: { gameChangers: [4, 6], tutors: Infinity, extraTurns: Infinity, landDenial: 0 },
};

/** The fewest and most lands any deck gets, whatever its curve. */
const LANDS: [min: number, max: number] = [33, 40];
/** Nonbasic lands by number of colours, and how many of them make two or more of those colours. */
const NONBASIC_LANDS: [total: number, multicolor: number][] = [[6, 0], [7, 0], [13, 7], [19, 12], [23, 16], [25, 18]];
/** What a deck needs before synergy, after the Command Zone deckbuilding template. */
const ROLE_QUOTAS: [role: number, count: number][] = [[ROLE.ramp, 10], [ROLE.draw, 10], [ROLE.removal, 9], [ROLE.wipe, 3]];
/** The most spells of mana value 0-1, 2, 3, 4, 5 and 6 or more, so the deck can be cast. */
const CURVE = [12, 19, 17, 12, 7, 5];
const OPTIMIZED_CURVE = [16, 22, 16, 9, 4, 3];
/** An expensive tribe such as Dragons still gets to be one: a theme may go this far past the curve. */
const THEMED_CURVE = [16, 24, 20, 15, 11, 11];
/** Creatures in an ordinary deck, a deck built on a creature type, and one built on instants and sorceries. */
const CREATURES = { normal: 28, tribal: 36, spells: 15 };
/** Cards nearly every Commander deck plays. */
const STAPLES = ["Sol Ring", "Arcane Signet"];
const MULTICOLOR_STAPLE = "Command Tower";
const BASICS: Record<string, string> = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };

/** mulberry32: a small seeded generator so rolls can be repeated and tested. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// How hard each deck type leans on popular cards: a higher power favours the front of
// the rank order, a wider window lets less played cards in. The window is also a
// share of the cards that fit the slot: a short list runs out of good cards sooner.
const LEAN: Record<DeckStyle | "default", [power: number, window: number, share: number]> = {
  default: [2, 400, 0.25],
  budget: [2, 400, 0.3],
  casual: [1.4, 500, 0.35],
  optimized: [3, 200, 0.15],
};
const MIN_WINDOW = 40;

/** Random, but leaning on popular cards: raising the draw to a power favours the front of a rank-sorted list. */
export function pickRanked<T extends { rank: number }>(sorted: T[], rng: () => number, style?: DeckStyle): T | undefined {
  if (sorted.length === 0) return undefined;
  const [power, window, share] = LEAN[style ?? "default"];
  const reach = Math.min(window, Math.max(MIN_WINDOW, Math.ceil(sorted.length * share)));
  return sorted[Math.floor(rng() ** power * Math.min(sorted.length, reach))];
}

export interface BuildOptions {
  theme?: Theme;
  style?: DeckStyle;
  /** Build around this commander instead of picking one. */
  commander?: string;
}

// How much of the deck follows a theme: one the player asked for leads every slot,
// the commander's own only colours the deck.
const PROMPT_SHARE = { roles: 1, rest: 0.7 };
const COMMANDER_SHARE = { roles: 0.35, rest: 0.75 };

const isLand = (card: PoolCard) => (card.types & TYPE.land) !== 0;
const isCreature = (card: PoolCard) => (card.types & TYPE.creature) !== 0;
const curveSlot = (card: PoolCard) => Math.min(Math.max(Math.floor(card.cmc) - 1, 0), CURVE.length - 1);

/**
 * Frank Karsten's land count for a 99-card library: 31.42, plus 3.13 per point of
 * average mana value, less 0.28 per ramp or draw spell costing two or less. The
 * engine's deck report (deck_report.rs) judges a deck's lands by the same formula.
 */
export function landsFor(spells: readonly PoolCard[]): number {
  const average = spells.reduce((sum, card) => sum + card.cmc, 0) / Math.max(spells.length, 1);
  const cheap = spells.filter((card) => card.cmc <= 2 && card.roles & (ROLE.ramp | ROLE.draw)).length;
  return Math.min(Math.max(Math.round(31.42 + 3.13 * average - 0.28 * cheap), LANDS[0]), LANDS[1]);
}

/** Splits basics by how many of the deck's cards need each colour; every colour gets at least one. */
function splitBasics(total: number, identity: string, spells: readonly PoolCard[]): { name: string; count: number }[] {
  if (!identity) return total > 0 ? [{ name: "Wastes", count: total }] : [];
  const needs = [...identity].map((color) => ({ color, need: 1 + spells.filter((card) => card.identity.includes(color)).length, count: 0 }));
  for (let i = 0; i < total; i++) {
    // The colour furthest below its share gets the next land (Sainte-Laguë).
    const next = needs.reduce((best, entry) => (entry.need / (2 * entry.count + 1) > best.need / (2 * best.count + 1) ? entry : best));
    next.count++;
  }
  return needs.filter(({ count }) => count > 0).map(({ color, count }) => ({ name: BASICS[color]!, count }));
}

/** A commander for the bracket and budget, one that fits the theme when any does. */
export function pickCommander(
  pool: PoolCard[],
  { theme = NO_THEME, style, target }: { theme?: Theme; style?: DeckStyle; target: TargetBracket },
  rng: () => number,
): PoolCard | undefined {
  const commanders = [...pool]
    .sort((a, b) => a.rank - b.rank)
    .filter(
      (card) =>
        card.flags & FLAG.commander &&
        (LIMITS[target].gameChangers[1] > 0 || !(card.flags & FLAG.gameChanger)) &&
        withinBudget(card, style, true),
    );
  const fitting = hasTheme(theme) ? commanders.filter((card) => matchesTheme(card, theme)) : [];
  return pickRanked(fitting.length ? fitting : commanders, rng, style);
}

/** The player named a commander the card pool doesn't have; trying again won't help. */
export class UnknownCommanderError extends Error {
  constructor(name?: string) {
    super(name ? `${name} can't be a commander` : "The card pool has no possible commander");
    this.name = "UnknownCommanderError";
  }
}

export function buildDeck(pool: PoolCard[], target: TargetBracket, rng: () => number, options: BuildOptions = {}): RolledDeck {
  const { theme: asked = NO_THEME, style } = options;
  const limits = LIMITS[target];
  const ranked = [...pool].sort((a, b) => a.rank - b.rank);
  const wanted = options.commander?.toLowerCase();
  const commander = wanted
    ? pool.find((card) => card.name.toLowerCase() === wanted && card.flags & FLAG.commander)
    : pickCommander(pool, { theme: asked, style, target }, rng);
  if (!commander) throw new UnknownCommanderError(options.commander);
  // With nothing asked for, the deck follows what its commander cares about.
  const theme = hasTheme(asked) ? asked : commanderTheme(commander);
  const themed = hasTheme(theme);
  const share = hasTheme(asked) ? PROMPT_SHARE : COMMANDER_SHARE;
  const curve = target === 4 || style === "optimized" ? OPTIMIZED_CURVE : CURVE;

  const inIdentity = (card: PoolCard) => [...card.identity].every((color) => commander.identity.includes(color));
  // A land that looks for basic land types has to find the deck's own.
  const findsOwnLands = (card: PoolCard) => !card.fetches || [...card.fetches].filter((color) => commander.identity.includes(color)).length >= Math.min(commander.identity.length, 2);
  const candidates = ranked.filter(
    (card) => card !== commander && !(card.flags & FLAG.basic) && inIdentity(card) && findsOwnLands(card) && withinBudget(card, style),
  );
  const spells = new Set<PoolCard>();
  const lands = new Set<PoolCard>();
  const slots = CURVE.map(() => 0);
  const count = { gameChangers: 0, tutors: 0, extraTurns: 0, landDenial: 0 };
  const allowed = (card: PoolCard) =>
    !spells.has(card) &&
    !lands.has(card) &&
    (!(card.flags & FLAG.gameChanger) || count.gameChangers < limits.gameChangers[1]) &&
    (!(card.roles & ROLE.tutor) || count.tutors < limits.tutors) &&
    (!(card.roles & ROLE.extraTurn) || count.extraTurns < limits.extraTurns) &&
    (!(card.roles & ROLE.landDenial) || count.landDenial < limits.landDenial);
  const take = (card: PoolCard | undefined): boolean => {
    if (!card) return false;
    (isLand(card) ? lands : spells).add(card);
    if (!isLand(card)) slots[curveSlot(card)]!++;
    if (card.flags & FLAG.gameChanger) count.gameChangers++;
    if (card.roles & ROLE.tutor) count.tutors++;
    if (card.roles & ROLE.extraTurn) count.extraTurns++;
    if (card.roles & ROLE.landDenial) count.landDenial++;
    return true;
  };
  const pickFrom = (match: (card: PoolCard) => boolean) =>
    take(pickRanked(candidates.filter((card) => allowed(card) && match(card)), rng, style));
  const pickSpell = (match: (card: PoolCard) => boolean, caps: readonly number[] = curve) =>
    pickFrom((card) => !isLand(card) && slots[curveSlot(card)]! < caps[curveSlot(card)]! && match(card));
  const pickThemed = (match: (card: PoolCard) => boolean) => pickSpell((card) => matchesTheme(card, theme) && match(card), THEMED_CURVE);
  const filling = (role: number) => [...spells].filter((card) => card.roles & role).length;

  for (const name of STAPLES) pickFrom((card) => card.name === name);
  if (commander.identity.length > 1) pickFrom((card) => card.name === MULTICOLOR_STAPLE);
  while (count.gameChangers < limits.gameChangers[0] && pickFrom((card) => (card.flags & FLAG.gameChanger) !== 0 && !isLand(card)));
  for (const [role, quota] of ROLE_QUOTAS) {
    const fits = (card: PoolCard) => (card.roles & role) !== 0;
    // A card that does two jobs counts for both, so the deck doesn't fill up on support.
    while (filling(role) < quota && ((themed && rng() < share.roles && pickThemed(fits)) || pickSpell(fits)));
  }

  // The rest: on theme where there is one, with enough creatures for the kind of deck.
  const creatures = theme.subtypes.length ? CREATURES.tribal : theme.themes & THEME.spellslinger ? CREATURES.spells : CREATURES.normal;
  while (spells.size < 99 - landsFor([...spells])) {
    const open = 99 - landsFor([...spells]) - spells.size;
    const creaturesWanted = creatures - [...spells].filter(isCreature).length;
    const creature = rng() < creaturesWanted / open;
    const kind = (card: PoolCard) => isCreature(card) === creature;
    const filled =
      (themed && rng() < share.rest && (pickThemed(kind) || pickThemed(() => true))) ||
      pickSpell(kind) ||
      pickSpell(() => true) ||
      pickFrom((card) => !isLand(card));
    if (!filled) break; // the pool ran out of spells in these colours: basics make up the rest
  }

  const [nonbasics, multicolor] = NONBASIC_LANDS[commander.identity.length]!;
  const room = 99 - spells.size;
  while (lands.size < Math.min(multicolor, room) && pickFrom((card) => isLand(card) && card.identity.length > 1));
  while (lands.size < Math.min(nonbasics, room) && pickFrom(isLand));

  const cards = [...spells, ...lands].map((card) => ({ name: card.name, count: 1 }));
  return { commander: commander.name, cards: [...cards, ...splitBasics(99 - cards.length, commander.identity, [...spells])] };
}

/** What a deck is made of, for the player to judge before keeping it. */
export interface DeckSummary {
  lands: number;
  creatures: number;
  ramp: number;
  draw: number;
  removal: number;
  /** Average mana value of the nonland cards. */
  averageCost: number;
  /** Known prices added up, in US cents. */
  price: number;
}

export function summarizeDeck(deck: RolledDeck, pool: readonly PoolCard[]): DeckSummary {
  const byName = new Map(pool.map((card) => [card.name, card]));
  const cards = deck.cards.flatMap(({ name, count }) => Array.from({ length: count }, () => byName.get(name)).filter((card) => card !== undefined));
  const spells = cards.filter((card) => !isLand(card));
  const having = (roles: number) => spells.filter((card) => card.roles & roles).length;
  const priced = [byName.get(deck.commander), ...cards].filter((card) => card && card.price > 0 && !(card.flags & FLAG.basic));
  return {
    lands: cards.length - spells.length,
    creatures: spells.filter(isCreature).length,
    ramp: having(ROLE.ramp),
    draw: having(ROLE.draw),
    removal: having(ROLE.removal | ROLE.wipe),
    averageCost: spells.reduce((sum, card) => sum + card.cmc, 0) / Math.max(spells.length, 1),
    price: priced.reduce((sum, card) => sum + card!.price, 0),
  };
}

export function rolledToParsedDeck(deck: RolledDeck): ParsedDeck {
  return { main: deck.cards, sideboard: [], commander: [deck.commander] };
}
