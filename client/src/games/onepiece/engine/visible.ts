import type { CardView, SeatView } from "./types";

export function visibleCards(view: SeatView): CardView[] {
  return Object.values(view.players)
    .flatMap((player) => [player.leader, player.stage, ...player.characters, ...player.hand, ...player.life, ...player.trash])
    .filter((card): card is CardView => card !== null);
}

/** Card numbers this seat can identify, including those named by the open question. */
export function visibleCardIds(view: SeatView): string[] {
  const ids = [...visibleCards(view).map((card) => card.cardId), view.prompt?.sourceCardId, ...(view.prompt?.options ?? []).map((option) => option.cardId), ...view.skipped];
  return [...new Set(ids.filter((id): id is string => !!id))];
}
