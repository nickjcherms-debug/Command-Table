import type { CardSearchFilters } from "./CardSearch";

/** How the typed mana value is compared with a card's. */
export type ManaValueComparison = "atMost" | "exactly" | "atLeast";

/** The inclusive bounds a comparison with `value` asks the engine for; none without a value. */
export function manaValueBounds(
  comparison: ManaValueComparison,
  value: number | undefined,
): Pick<CardSearchFilters, "cmcMin" | "cmcMax"> {
  return {
    cmcMin: comparison === "atMost" ? undefined : value,
    cmcMax: comparison === "atLeast" ? undefined : value,
  };
}

/** The comparison a pair of bounds stands for; null while no value is set. */
export function manaValueComparison({ cmcMin, cmcMax }: Pick<CardSearchFilters, "cmcMin" | "cmcMax">): ManaValueComparison | null {
  if (cmcMin === undefined) return cmcMax === undefined ? null : "atMost";
  return cmcMax === undefined ? "atLeast" : "exactly";
}

/**
 * True when the user has entered real search criteria. Deliberately excludes
 * `browseFormat` (a legality lens, not a query). This is the single authority
 * for "is a search active" — the search trigger, the debounce, and the deck
 * builder's deck-vs-results canvas swap all key off it, so they can't desync.
 *
 * Lives in its own module (not CardSearch.tsx) so consumers can import it
 * without pulling in the CardSearch component — and so test mocks of CardSearch
 * don't shadow it.
 */
export function hasSearchCriteria(filters: CardSearchFilters): boolean {
  return Boolean(
    // `text` is the raw, untrimmed input box value, so a whitespace-only query
    // ("   ") is not real criteria — trim before testing, or it would trip the
    // search trigger + deck-vs-results canvas swap for an effectively empty query.
    filters.text.trim()
      || filters.colors.length > 0
      || filters.type
      || filters.cmcMin !== undefined
      || filters.cmcMax !== undefined
      || filters.sets.length > 0,
  );
}
