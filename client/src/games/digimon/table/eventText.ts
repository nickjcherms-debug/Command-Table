// Formats engine events for the game log: picks a message and fills it with the
// fields the engine sent. Events that only matter to animations are skipped.
import type { EngineEvent } from "../engine/types";

export type LogKey =
  | "matchStarted"
  | "turnStarted"
  | "hatched"
  | "movedFromBreeding"
  | "played"
  | "digivolved"
  | "attackPlayer"
  | "attackDigimon"
  | "blocked"
  | "securityRevealed"
  | "deleted"
  | "effect"
  | "gameOver";

export interface LogLine {
  key: LogKey;
  /** The seat the line is about, when there is one (for colouring). */
  seat: number | null;
  values: Record<string, string | number>;
}

const str = (value: unknown) => (typeof value === "string" ? value : "");
const num = (value: unknown) => (typeof value === "number" ? value : null);

export function eventLine(
  event: EngineEvent,
  nameOf: (cardId: string) => string,
  playerName: (seat: number) => string,
  permanentName: (permanentId: string) => string,
): LogLine | null {
  const seat = num(event.seat);
  const who = seat === null ? "" : playerName(seat);
  switch (event.kind) {
    case "matchStarted":
      return { key: "matchStarted", seat: num(event.firstSeat), values: { name: playerName(num(event.firstSeat) ?? 0) } };
    case "turnEnded":
      return { key: "turnStarted", seat: num(event.nextSeat), values: { name: playerName(num(event.nextSeat) ?? 0), turn: (num(event.turnCount) ?? 0) + 1 } };
    case "hatched":
      return { key: "hatched", seat, values: { name: who, card: nameOf(str(event.cardId)) } };
    case "movedFromBreeding":
      return { key: "movedFromBreeding", seat, values: { name: who, card: nameOf(str(event.cardId)) } };
    case "cardPlayed":
      return { key: "played", seat, values: { name: who, card: nameOf(str(event.cardId)) } };
    case "digivolved":
      return { key: "digivolved", seat, values: { name: who, card: nameOf(str(event.cardId)) } };
    case "attackDeclared": {
      const target = event.target as { kind?: string; permanentId?: string } | undefined;
      const attacker = nameOf(str(event.attackerCardId));
      return target?.kind === "permanent"
        ? { key: "attackDigimon", seat, values: { card: attacker, target: permanentName(str(target.permanentId)) } }
        : { key: "attackPlayer", seat, values: { card: attacker } };
    }
    case "blocked":
      return { key: "blocked", seat: null, values: { card: permanentName(str(event.blockerPermanentId)) } };
    case "securityRevealed":
      return { key: "securityRevealed", seat, values: { name: who, card: nameOf(str(event.revealedCardId)) } };
    case "combatResolved": {
      const deleted = Array.isArray(event.deletedPermanentIds) ? (event.deletedPermanentIds as string[]) : [];
      return deleted.length > 0 ? { key: "deleted", seat: null, values: { cards: deleted.map(permanentName).join(", ") } } : null;
    }
    case "effectResolved": {
      const description = str(event.description);
      return description ? { key: "effect", seat, values: { card: nameOf(str(event.sourceCardId)), effect: description } } : null;
    }
    case "gameOver": {
      const result = event.result as { winnerSeat?: number } | undefined;
      return { key: "gameOver", seat: result?.winnerSeat ?? null, values: { name: result?.winnerSeat === undefined ? "" : playerName(result.winnerSeat) } };
    }
    default:
      return null;
  }
}
