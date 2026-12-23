/** An action from either device: an offered action by index or a mulligan (for the table state it was offered in), or a pass. */
export type OnlineAction = { index: number; stateId: number } | { alterHand: string[]; stateId: number } | { pass: true };

/** Trust boundary for actions from another device; the engine refuses stale or out-of-range picks itself. */
export const parseOnlineAction = (value: unknown): OnlineAction | null => {
  const a = value as { index?: unknown; stateId?: unknown; alterHand?: unknown; pass?: unknown } | null;
  if (a?.pass === true) return { pass: true };
  if (Array.isArray(a?.alterHand)) {
    const ids: unknown[] = a.alterHand;
    return Number.isInteger(a.stateId) && ids.length <= 7 && ids.every((id) => typeof id === "string") ? { alterHand: ids as string[], stateId: a.stateId as number } : null;
  }
  return a && Number.isInteger(a.index) && Number.isInteger(a.stateId) && (a.index as number) >= 0 ? { index: a.index as number, stateId: a.stateId as number } : null;
};
