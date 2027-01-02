import { THEME, type PoolCard } from "./pool";

/** What a theme prompt asks for: EDHREC-style theme tags and creature types. */
export interface Theme {
  themes: number;
  subtypes: string[];
}

/** edhgen.ai's deck types, minus cEDH (the generator's brackets stop at 4). */
export type DeckStyle = "budget" | "casual" | "optimized";

export const NO_THEME: Theme = { themes: 0, subtypes: [] };
export const BUDGET_CARD_CENTS = 300;
export const BUDGET_COMMANDER_CENTS = 1000;

// Prompt words for each theme, named the way EDHREC names its theme pages.
const WORDS: Record<string, number> = {
  token: THEME.tokens, tokens: THEME.tokens, "go-wide": THEME.tokens,
  counter: THEME.counters, counters: THEME.counters, "+1/+1": THEME.counters,
  life: THEME.lifegain, lifegain: THEME.lifegain, lifelink: THEME.lifegain,
  aristocrats: THEME.sacrifice, sacrifice: THEME.sacrifice, sac: THEME.sacrifice, death: THEME.sacrifice,
  graveyard: THEME.graveyard, reanimator: THEME.graveyard, reanimate: THEME.graveyard, recursion: THEME.graveyard,
  artifact: THEME.artifacts, artifacts: THEME.artifacts,
  enchantment: THEME.enchantments, enchantments: THEME.enchantments, enchantress: THEME.enchantments,
  spells: THEME.spellslinger, spellslinger: THEME.spellslinger, instants: THEME.spellslinger, storm: THEME.spellslinger,
  landfall: THEME.landfall, lands: THEME.landfall,
  voltron: THEME.voltron, equipment: THEME.voltron, auras: THEME.voltron, aura: THEME.voltron,
  flying: THEME.flying, flyers: THEME.flying, fliers: THEME.flying,
  chaos: THEME.chaos, random: THEME.chaos, coin: THEME.chaos, dice: THEME.chaos,
  blink: THEME.blink, flicker: THEME.blink,
  treasure: THEME.treasure, treasures: THEME.treasure,
  wheel: THEME.wheels, wheels: THEME.wheels,
  mill: THEME.mill, milling: THEME.mill,
};

/** Singular forms to try for a plural creature type: elves → elf, wolves → wolf, dragons → dragon. */
function singulars(word: string): string[] {
  const forms = [word];
  if (word.endsWith("ves")) forms.push(`${word.slice(0, -3)}f`);
  if (word.endsWith("ies")) forms.push(`${word.slice(0, -3)}y`);
  if (word.endsWith("es")) forms.push(word.slice(0, -2));
  if (word.endsWith("s")) forms.push(word.slice(0, -1));
  return forms;
}

/** Reads a free-text prompt such as "Chaos" or "elf lifegain" into themes and known creature types. */
export function parseThemePrompt(prompt: string, knownSubtypes: ReadonlySet<string>): Theme {
  let themes = 0;
  const subtypes: string[] = [];
  for (const word of prompt.toLowerCase().split(/[^a-z0-9+/'-]+/).filter(Boolean)) {
    themes |= WORDS[word] ?? 0;
    const type = singulars(word).find((form) => knownSubtypes.has(form));
    if (type && !subtypes.includes(type)) subtypes.push(type);
  }
  return { themes, subtypes };
}

/** Every creature type in the pool, for recognising tribal prompts. */
export function poolSubtypes(pool: readonly PoolCard[]): Set<string> {
  return new Set(pool.flatMap((card) => (card.subtypes ? card.subtypes.split(" ") : [])));
}

/**
 * What a commander's own text asks for, when the player asked for nothing. One that
 * names creature types wants those creatures above all: its other tags (Krenko makes
 * tokens) fit too many cards to lead. Flying is left out: having it says nothing
 * about the rest of the deck.
 */
export function commanderTheme(commander: PoolCard): Theme {
  return commander.tribes
    ? { themes: 0, subtypes: commander.tribes.split(" ") }
    : { themes: commander.themes & ~THEME.flying, subtypes: [] };
}

export const hasTheme = (theme: Theme) => theme.themes !== 0 || theme.subtypes.length > 0;

export function matchesTheme(card: PoolCard, theme: Theme): boolean {
  if (card.themes & theme.themes) return true;
  return theme.subtypes.length > 0 && card.subtypes.split(" ").some((type) => theme.subtypes.includes(type));
}

/** Unknown prices pass: they are mostly basics and cards with no paper market. */
export function withinBudget(card: PoolCard, style: DeckStyle | undefined, isCommander = false): boolean {
  return style !== "budget" || card.price < 0 || card.price <= (isCommander ? BUDGET_COMMANDER_CENTS : BUDGET_CARD_CENTS);
}
