// Digivolution sources for the table's stacks (issue #38), derived once here so the
// client only draws them.
//
// Comprehensive Rules (Ver. 4.4): cards under a Digimon are its digivolution cards
// (4-3-2), whatever their category, so a Digi-Egg counts; the Digimon gains their
// inherited effects (4-3-3); the stacking order of cards under a Digimon can't change
// (4-7-3); they're face up unless an effect says otherwise (4-7-5), and a face-down
// one has no card information (4-7-9).
//
// Aegis keeps `Permanent.stack` bottom-first (the Digi-Egg first, the card directly
// under the top card last). The table lists them newest-first, top to bottom.
import { getCardDefinition } from "@aegis/shared/cards/registry";

export interface DigivolutionSource {
  instanceId: string;
  /** Undefined for a face-down card, which carries no card information. */
  cardId?: string;
  level: number | null;
  name: string | null;
  inheritedEffectText: string;
  faceUp: boolean;
}

type Json = Record<string, unknown>;

export function sourcesOf(stack: readonly Json[]): DigivolutionSource[] {
  return [...stack].reverse().map((card) => {
    const cardId = typeof card.cardId === "string" && card.cardId.length > 0 ? card.cardId : undefined;
    const faceUp = card.faceUp !== false && cardId !== undefined;
    const definition = faceUp ? getCardDefinition(cardId!) : undefined;
    return {
      instanceId: String(card.instanceId ?? ""),
      ...(faceUp ? { cardId } : {}),
      level: definition?.level ?? null,
      name: definition?.nameEn ?? null,
      inheritedEffectText: definition?.inheritedEffectText ?? "",
      faceUp,
    };
  });
}

/** Adds `sources` (newest first) to every permanent in a seat view, in place. */
export function addDigivolutionSources(view: Json): void {
  const players = Array.isArray(view.players) ? (view.players as Json[]) : [];
  for (const player of players) {
    const permanents = [...(Array.isArray(player.battleArea) ? (player.battleArea as Json[]) : [])];
    if (player.breeding && typeof player.breeding === "object") permanents.push(player.breeding as Json);
    for (const permanent of permanents) {
      permanent.sources = sourcesOf(Array.isArray(permanent.stack) ? (permanent.stack as Json[]) : []);
    }
  }
}
