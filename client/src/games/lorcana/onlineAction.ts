import type { ChoiceAnswer } from "./engine/types";

/** An action from either device: an offered action by index, a mulligan or an answer to an effect (for the table state it was offered in), or a pass. */
export type OnlineAction =
  | { index: number; stateId: number }
  | { alterHand: string[]; stateId: number }
  | { choose: string; answer: ChoiceAnswer; stateId: number }
  | { pass: true };

const isIds = (value: unknown, max: number): value is string[] => Array.isArray(value) && value.length <= max && value.every((id) => typeof id === "string");

/** No effect picks from more cards than one deck and hand hold; the engine checks the real limits. */
const MAX_PICKS = 200;

const parseAnswer = (value: unknown): ChoiceAnswer | null => {
  const a = value as { picks?: unknown; places?: unknown; decline?: unknown } | null | undefined;
  if (a?.decline === true) return { decline: true };
  if (isIds(a?.picks, MAX_PICKS)) return { picks: a.picks };
  if (!Array.isArray(a?.places) || a.places.length > 10) return null;
  const places = (a.places as ({ id?: unknown; cardIds?: unknown } | null)[]).flatMap((place) => (typeof place?.id === "string" && isIds(place.cardIds, MAX_PICKS) ? [{ id: place.id, cardIds: place.cardIds }] : []));
  return places.length === a.places.length ? { places } : null;
};

/** Trust boundary for actions from another device; the engine refuses stale or out-of-range picks itself. */
export const parseOnlineAction = (value: unknown): OnlineAction | null => {
  const a = value as { index?: unknown; stateId?: unknown; alterHand?: unknown; choose?: unknown; answer?: unknown; pass?: unknown } | null;
  if (a?.pass === true) return { pass: true };
  if (!a || !Number.isInteger(a.stateId)) return null;
  const stateId = a.stateId as number;
  if (a.alterHand !== undefined) return isIds(a.alterHand, 7) ? { alterHand: a.alterHand, stateId } : null;
  if (a.choose !== undefined) {
    const answer = parseAnswer(a.answer);
    return typeof a.choose === "string" && answer ? { choose: a.choose, answer, stateId } : null;
  }
  return Number.isInteger(a.index) && (a.index as number) >= 0 ? { index: a.index as number, stateId } : null;
};
