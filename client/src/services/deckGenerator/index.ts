import { estimateDeckBracket } from "../bracketEstimate";
import { expandParsedDeck, type ParsedDeck } from "../deckParser";
import { UNDECLARED_COMBO } from "../../types/bracketEstimate";
import { buildDeck, seededRng, type RolledDeck, type TargetBracket } from "./build";
import { fitToBracket, TARGET_TIER, type DeckEstimator } from "./fit";
import { loadCommanderPool } from "./pool";

export type { RolledDeck, TargetBracket } from "./build";

export function rolledToParsedDeck(deck: RolledDeck): ParsedDeck {
  return { main: deck.cards, sideboard: [], commander: [deck.commander] };
}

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
}

/** Rolls a commander and builds a 100-card deck around it for the chosen bracket. */
export async function rollDeck(target: TargetBracket, seed = Math.floor(Math.random() * 2 ** 32)): Promise<RollResult> {
  const pool = await loadCommanderPool();
  const deck = buildDeck(pool, target, seededRng(seed));
  return fitToBracket(deck, target, pool, engineEstimate, seededRng(seed ^ 0x9e3779b9));
}
