import type { ParsedDeck } from "../deckParser";
import { FLAG, ROLE, TYPE, type PoolCard } from "./pool";
import { hasTheme, matchesTheme, NO_THEME, withinBudget, type DeckStyle, type Theme } from "./themes";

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

const LANDS = 36;
const NONBASIC_LANDS = 10;
const ROLE_QUOTAS: [role: number, count: number][] = [[ROLE.ramp, 10], [ROLE.draw, 10], [ROLE.removal, 8], [ROLE.wipe, 2]];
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
// the rank order, a wider window lets less played cards in. No style keeps the
// original roll (power 2, 400 cards), so earlier seeds roll the same decks.
const LEAN: Record<DeckStyle | "default", [power: number, window: number]> = {
  default: [2, 400],
  budget: [2, 400],
  casual: [1.4, 700],
  optimized: [3, 200],
};

/** Random, but leaning on popular cards: raising the draw to a power favours the front of a rank-sorted list. */
export function pickRanked<T extends { rank: number }>(sorted: T[], rng: () => number, style?: DeckStyle): T | undefined {
  if (sorted.length === 0) return undefined;
  const [power, window] = LEAN[style ?? "default"];
  return sorted[Math.floor(rng() ** power * Math.min(sorted.length, window))];
}

export interface BuildOptions {
  theme?: Theme;
  style?: DeckStyle;
  /** Build around this commander instead of picking one. */
  commander?: string;
}

const THEMED_SHARE = 0.7;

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

export function buildDeck(pool: PoolCard[], target: TargetBracket, rng: () => number, options: BuildOptions = {}): RolledDeck {
  const { theme = NO_THEME, style } = options;
  const limits = LIMITS[target];
  const ranked = [...pool].sort((a, b) => a.rank - b.rank);
  const commander = options.commander
    ? pool.find((card) => card.name === options.commander && card.flags & FLAG.commander)
    : pickCommander(pool, { theme, style, target }, rng);
  if (!commander) throw new Error(options.commander ? `${options.commander} can't be a commander` : "The card pool has no possible commander");
  const themed = hasTheme(theme);

  const inIdentity = (card: PoolCard) => [...card.identity].every((color) => commander.identity.includes(color));
  const candidates = ranked.filter(
    (card) => card !== commander && !(card.flags & FLAG.basic) && inIdentity(card) && withinBudget(card, style),
  );
  const chosen = new Set<PoolCard>();
  const count = { gameChangers: 0, tutors: 0, extraTurns: 0, landDenial: 0 };
  const allowed = (card: PoolCard) =>
    !chosen.has(card) &&
    (!(card.flags & FLAG.gameChanger) || count.gameChangers < limits.gameChangers[1]) &&
    (!(card.roles & ROLE.tutor) || count.tutors < limits.tutors) &&
    (!(card.roles & ROLE.extraTurn) || count.extraTurns < limits.extraTurns) &&
    (!(card.roles & ROLE.landDenial) || count.landDenial < limits.landDenial);
  const take = (card: PoolCard | undefined): boolean => {
    if (!card) return false;
    chosen.add(card);
    if (card.flags & FLAG.gameChanger) count.gameChangers++;
    if (card.roles & ROLE.tutor) count.tutors++;
    if (card.roles & ROLE.extraTurn) count.extraTurns++;
    if (card.roles & ROLE.landDenial) count.landDenial++;
    return true;
  };
  const pickFrom = (match: (card: PoolCard) => boolean) =>
    take(pickRanked(candidates.filter((card) => match(card) && allowed(card)), rng, style));
  // Themed decks try an on-theme card first for every slot, then fall back to any card.
  const pickThemed = (match: (card: PoolCard) => boolean) =>
    (themed && pickFrom((card) => match(card) && matchesTheme(card, theme))) || pickFrom(match);
  const isLand = (card: PoolCard) => (card.types & TYPE.land) !== 0;

  for (let i = 0; i < limits.gameChangers[0]; i++) pickFrom((card) => (card.flags & FLAG.gameChanger) !== 0 && !isLand(card));
  for (const [role, quota] of ROLE_QUOTAS) {
    for (let i = 0; i < quota; i++) pickThemed((card) => (card.roles & role) !== 0 && !isLand(card));
  }
  for (let i = 0; i < NONBASIC_LANDS; i++) pickFrom(isLand);
  const nonbasicLands = [...chosen].filter(isLand).length;
  const spells = 99 - LANDS;
  // The rest: popular spells, about six in ten of them creatures.
  while ([...chosen].length - nonbasicLands < spells) {
    const wantCreature = rng() < 0.6;
    const filled =
      (themed && rng() < THEMED_SHARE && pickFrom((card) => !isLand(card) && matchesTheme(card, theme))) ||
      (wantCreature && pickFrom((card) => (card.types & TYPE.creature) !== 0 && !isLand(card))) ||
      pickFrom((card) => !isLand(card));
    if (!filled) break; // the pool ran out of spells in these colours: basics make up the rest
  }

  const cards = [...chosen].map((card) => ({ name: card.name, count: 1 }));
  const basicNames = commander.identity ? [...commander.identity].map((color) => BASICS[color]!) : ["Wastes"];
  const basics = 99 - cards.length;
  basicNames.forEach((name, i) => {
    const share = Math.floor(basics / basicNames.length) + (i < basics % basicNames.length ? 1 : 0);
    if (share > 0) cards.push({ name, count: share });
  });
  return { commander: commander.name, cards };
}

export function rolledToParsedDeck(deck: RolledDeck): ParsedDeck {
  return { main: deck.cards, sideboard: [], commander: [deck.commander] };
}
