import type { CardView, SeatView } from "./types";

/** Card ids a seat can see: every face-up card in its view. */
export function visibleCardIds(view: SeatView): string[] {
  const out: string[] = [];
  const add = (card: CardView | undefined) => {
    if (!card) return;
    if (card.id) out.push(card.id);
    card.upgrades?.forEach(add);
    card.capturedUnits?.forEach(add);
  };
  for (const player of Object.values(view.players)) {
    for (const shown of player.promptState?.displayCards ?? []) if (shown.id) out.push(shown.id);
    add(player.base);
    player.leaders.forEach(add);
    for (const pile of Object.values(player.cardPiles)) pile?.forEach(add);
  }
  return out;
}
