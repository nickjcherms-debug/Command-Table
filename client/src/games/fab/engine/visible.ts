import type { CardSlot, SeatView } from "./types";

/** Every card a seat's view shows, as engine slots (hero, equipment, zones, combat, stack). */
export function visibleCardSlots(view: SeatView): CardSlot[] {
  const out: CardSlot[] = [];
  for (const player of Object.values(view.players)) {
    const { head, chest, arms, legs } = player.equipment;
    out.push(player.hero, head, chest, arms, legs, ...player.weapons, ...player.hand, ...player.arsenal, ...player.pitch, ...player.graveyard, ...player.banished, ...player.arena);
  }
  if (view.combat?.active) out.push(view.combat.active.attack, ...view.combat.active.defenders);
  for (const item of view.stack) out.push(item.source);
  return out;
}

/** Card ids a seat's view shows; online play sends the other device only these. */
export function visibleCardIds(view: SeatView): string[] {
  return visibleCardSlots(view).flatMap((slot) => (slot ? [slot.cardId] : []));
}
