import { estimateDeckBracket } from "../bracketEstimate";
import { expandParsedDeck } from "../deckParser";
import { UNDECLARED_COMBO } from "../../types/bracketEstimate";
import { buildDeck, pickCommander, rolledToParsedDeck, seededRng, summarizeDeck, type DeckSummary, type RolledDeck, type TargetBracket } from "./build";
import { fitToBracket, TARGET_TIER, type DeckEstimator } from "./fit";
import { FLAG, loadCommanderPool } from "./pool";
import { parseThemePrompt, poolSubtypes, type DeckStyle } from "./themes";

export type { DeckSummary, RolledDeck, TargetBracket } from "./build";
export type { DeckStyle } from "./themes";
export { rolledToParsedDeck, UnknownCommanderError } from "./build";

/** The engine's own bracket reading, with the target as the declared tier. */
const engineEstimate: DeckEstimator = (deck, target) =>
  estimateDeckBracket({
    deck: { ...expandParsedDeck(rolledToParsedDeck(deck)), combo_declaration: UNDECLARED_COMBO },
    declared_tier: TARGET_TIER[target],
  });

export interface RollResult {
  deck: RolledDeck;
  /** The engine's reading after fitting; null when card data was unavailable. */
  tier: 1 | 2 | 3 | 4 | 5 | null;
  summary: DeckSummary;
}

export interface GenerateOptions {
  target: TargetBracket;
  /** Free text such as "Chaos" or "elf lifegain"; empty for no theme. */
  prompt?: string;
  style?: DeckStyle;
  /** Build around this commander instead of picking one. */
  commander?: string;
  seed?: number;
}

const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/** Builds a 100-card deck for the bracket, steered by a theme prompt, deck type and optional commander. */
export async function generateDeck({ target, prompt = "", style, commander, seed = newSeed() }: GenerateOptions): Promise<RollResult> {
  const pool = await loadCommanderPool();
  const theme = parseThemePrompt(prompt, poolSubtypes(pool));
  const deck = buildDeck(pool, target, seededRng(seed), { theme, style, commander: commander || undefined });
  const fitted = await fitToBracket(deck, target, pool, engineEstimate, seededRng(seed ^ 0x9e3779b9));
  return { ...fitted, summary: summarizeDeck(fitted.deck, pool) };
}

/** Rolls a commander and builds a 100-card deck around it for the chosen bracket. */
export const rollDeck = (target: TargetBracket, seed?: number) => generateDeck({ target, seed });

/** A commander for the theme, deck type and bracket, or null when the pool has none. */
export async function generateCommander({ target, prompt = "", style }: Omit<GenerateOptions, "commander">): Promise<string | null> {
  const pool = await loadCommanderPool();
  return pickCommander(pool, { theme: parseThemePrompt(prompt, poolSubtypes(pool)), style, target }, seededRng(newSeed()))?.name ?? null;
}

/** Every possible commander's name, for the commander field's suggestions. */
export async function commanderNames(): Promise<string[]> {
  const pool = await loadCommanderPool();
  return pool.filter((card) => card.flags & FLAG.commander).map((card) => card.name).sort();
}
