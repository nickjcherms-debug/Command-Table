import type { CardView, DecisionRequest, SeatView } from "../engine/types";

/** Every card and permanent this seat can see, by instance id and permanent id. */
export function indexVisibleCards(view: SeatView, decision?: DecisionRequest): Map<string, CardView> {
  const index = new Map<string, CardView>();
  for (const player of view.players) {
    for (const card of [...(player.hand ?? []), ...(player.security ?? []), ...player.trash]) index.set(card.instanceId, card);
    for (const permanent of [...player.battleArea, ...(player.breeding ? [player.breeding] : [])]) {
      index.set(permanent.permanentId, permanent.topCard);
      index.set(permanent.topCard.instanceId, permanent.topCard);
      for (const card of [...permanent.stack, ...permanent.linked]) index.set(card.instanceId, card);
    }
  }
  for (const card of decision?.options?.visibleCards ?? []) {
    if (!index.has(card.instanceId)) index.set(card.instanceId, { instanceId: card.instanceId, cardId: card.cardId, artId: card.artId, ownerSeat: decision!.seat, faceUp: true });
  }
  return index;
}
