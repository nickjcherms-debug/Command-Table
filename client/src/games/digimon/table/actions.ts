// Turns a seat's view into the actions the table offers. Everything here reads
// what the engine already projected (playableFromHand, digivolveRoutes,
// attackablePermanentIds, ...); nothing re-derives a rule.
import type { CardView, Intent, PermanentView, Seat, SeatView } from "../engine/types";

export type ActionLabel =
  | { key: "play"; cost: number }
  | { key: "digivolve"; cost: number; onto: string }
  | { key: "attackPlayer" }
  | { key: "attackDigimon"; target: string }
  | { key: "moveOut" }
  | { key: "effect"; description: string };

export interface TableAction {
  id: string;
  label: ActionLabel;
  intent: Intent;
}

interface EffectEntry {
  instanceId: string;
  effectKey: string;
  description: string;
}

function parseEffects(json: string | undefined): EffectEntry[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? (parsed as EffectEntry[]) : [];
  } catch {
    return [];
  }
}

function permanentName(view: SeatView, permanentId: string, nameOf: (cardId?: string) => string): string {
  for (const player of view.players) {
    for (const permanent of [...player.battleArea, ...(player.breeding ? [player.breeding] : [])]) {
      if (permanent.permanentId === permanentId) return nameOf(permanent.topCard.cardId);
    }
  }
  return "?";
}

/** True when this seat can take main-phase actions right now. */
export function canActInMain(view: SeatView, seat: Seat): boolean {
  return !view.gameOver && view.inputSeat === seat && view.turnSeat === seat && view.phase === "Main" && !view.pendingDecision && !view.combatWindow;
}

export function canActInBreeding(view: SeatView, seat: Seat): boolean {
  return !view.gameOver && view.inputSeat === seat && view.turnSeat === seat && view.phase === "Breeding" && !view.pendingDecision;
}

export function handCardActions(view: SeatView, seat: Seat, card: CardView, nameOf: (cardId?: string) => string): TableAction[] {
  if (!canActInMain(view, seat)) return [];
  const actions: TableAction[] = [];
  if (card.playableFromHand) {
    actions.push({
      id: `play:${card.instanceId}`,
      label: { key: "play", cost: Math.max(card.projectedPlayCost ?? 0, 0) },
      intent: { type: "playCard", instanceId: card.instanceId },
    });
  }
  const routes = card.digivolveRoutes ?? [];
  const seen = new Set<string>();
  for (const route of routes) {
    const alternate = route.alternateRequirementIndex >= 0;
    const id = `digivolve:${card.instanceId}:${route.permanentId}:${route.alternateRequirementIndex}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const name = permanentName(view, route.permanentId, nameOf);
    const cost = Math.max(route.projectedCost, 0);
    const peers = routes.filter((other) =>
      Math.max(other.projectedCost, 0) === cost && permanentName(view, other.permanentId, nameOf) === name,
    );
    let onto = name;
    if (peers.some((other) => other.permanentId !== route.permanentId)) {
      const owner = view.players[seat]!;
      const slot = owner.battleArea.findIndex((p) => p.permanentId === route.permanentId);
      onto += slot >= 0 ? ` · #${slot + 1}` : " · Raising";
    }
    if (peers.some((other) => other.permanentId === route.permanentId && other.alternateRequirementIndex !== route.alternateRequirementIndex)) {
      onto += alternate ? ` · Alt ${route.alternateRequirementIndex + 1}` : " · Standard";
    }
    actions.push({
      id,
      label: { key: "digivolve", cost, onto },
      intent: {
        type: "digivolve",
        permanentId: route.permanentId,
        instanceId: card.instanceId,
        ...(alternate ? { useAlternateCost: true, alternateRequirementIndex: route.alternateRequirementIndex } : {}),
      },
    });
  }
  for (const effect of parseEffects(card.activatableEffectsJson)) {
    actions.push({
      id: `effect:${effect.instanceId}:${effect.effectKey}`,
      label: { key: "effect", description: effect.description },
      intent: { type: "activateEffect", sourceInstanceId: effect.instanceId, effectKey: effect.effectKey },
    });
  }
  return actions;
}

export function permanentActions(view: SeatView, seat: Seat, permanent: PermanentView, nameOf: (cardId?: string) => string): TableAction[] {
  if (permanent.controllerSeat !== seat) return [];
  if (permanent.inBreeding) {
    return canActInBreeding(view, seat)
      ? [{ id: `move:${permanent.permanentId}`, label: { key: "moveOut" }, intent: { type: "moveFromBreeding", permanentId: permanent.permanentId } }]
      : [];
  }
  if (!canActInMain(view, seat)) return [];
  const actions: TableAction[] = [];
  if (permanent.canAttackPlayer) {
    actions.push({
      id: `attack:${permanent.permanentId}:player`,
      label: { key: "attackPlayer" },
      intent: { type: "attack", attackerPermanentId: permanent.permanentId, target: { kind: "player" } },
    });
  }
  for (const target of permanent.attackablePermanentIds) {
    actions.push({
      id: `attack:${permanent.permanentId}:${target}`,
      label: { key: "attackDigimon", target: permanentName(view, target, nameOf) },
      intent: { type: "attack", attackerPermanentId: permanent.permanentId, target: { kind: "permanent", permanentId: target } },
    });
  }
  for (const effect of parseEffects(permanent.activatableEffectsJson)) {
    actions.push({
      id: `effect:${effect.instanceId}:${effect.effectKey}`,
      label: { key: "effect", description: effect.description },
      intent: { type: "activateEffect", sourceInstanceId: effect.instanceId, effectKey: effect.effectKey },
    });
  }
  return actions;
}

/** Memory from this seat's side of the gauge (positive = yours to spend). */
export function memoryFor(view: SeatView, seat: Seat): number {
  return view.turnSeat === seat ? view.memory : -view.memory;
}

/** The seat a same-device table should show: whoever the engine waits on, else the turn player. */
export function seatToShow(view: SeatView, humanSeats: readonly Seat[], current: Seat): Seat {
  const candidates: (Seat | null | undefined)[] = [view.pendingDecision?.seat, view.combatWindow?.seat, view.inputSeat, view.turnSeat];
  for (const candidate of candidates) {
    if (candidate !== null && candidate !== undefined && humanSeats.includes(candidate)) return candidate;
  }
  return current;
}
