import type { ReportableCard } from "./GameReportButton";

/** The cards seen in a match, as a game's engine keeps them (id → card), in the shape the report dialog takes. */
export function reportableCards<C>(
  cards: Record<string, C>,
  describe: (card: C) => Omit<ReportableCard, "id">,
): ReportableCard[] {
  return Object.entries(cards).map(([id, card]) => ({ id, ...describe(card) }));
}
