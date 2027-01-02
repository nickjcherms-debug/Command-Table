// Turns Aegis's own events into the shared table's sounds and effects.
import type { Cue } from "../../shared/hud/cues";
import type { EngineEvent } from "../engine/types";

const text = (value: unknown) => (typeof value === "string" ? value : undefined);

function cuesOf(event: EngineEvent): Omit<Cue, "id">[] {
  const seat = typeof event.seat === "number" ? String(event.seat) : undefined;
  switch (event.kind) {
    case "hatched":
    case "cardPlayed":
    case "digivolved":
      return [{ kind: "play", seat, cardId: text(event.permanentId) }];
    case "attackDeclared":
      return [{ kind: "attack", seat, cardId: text(event.attackerPermanentId) }];
    case "blocked":
      return [{ kind: "block", cardId: text(event.blockerPermanentId) }];
    case "securityRevealed":
      // `seat` lost the card: one of their security.
      return [{ kind: "damage", seat, amount: 1 }];
    case "combatResolved":
      return (Array.isArray(event.deletedPermanentIds) ? event.deletedPermanentIds : []).map((id) => ({ kind: "destroy", cardId: text(id) }));
    case "effectResolved":
      return [{ kind: "ability", seat, cardId: text(event.sourcePermanentId) }];
    default:
      return [];
  }
}

/** The log's cues. An event from a host that doesn't number them makes none. */
export function eventCues(log: readonly EngineEvent[]): Cue[] {
  return log.flatMap((event) => (typeof event.seq === "number" ? cuesOf(event).map((cue) => ({ id: event.seq as number, ...cue })) : []));
}
