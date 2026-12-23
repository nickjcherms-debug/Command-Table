import { useState } from "react";

import type { SeatView } from "../engine/types";

/**
 * The engine's question on the table now, and the cards or players picked for it so
 * far. Picks live here so that cards on the table and the choice sheet toggle the
 * same list; they are dropped when the table changes.
 */
export function useChoice(view: SeatView) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [held, setHeld] = useState<{ key: string; picks: string[] }>({ key: "", picks: [] });
  const choice = view.choices.find((other) => other.id === openId) ?? view.choices[0];
  const key = `${view.stateId}:${choice?.id}`;
  const picks = held.key === key ? held.picks : [];
  // Each pick with its own role ("from", then "to") has its own list.
  const inOrder = (choice?.candidates.length ?? 0) > 1;
  const nextIds = choice ? (choice.candidates[picks.length] ?? choice.candidates[inOrder ? choice.candidates.length - 1 : 0] ?? []) : [];
  const full = choice !== undefined && picks.length >= choice.max;
  /** With one card to pick, tapping another moves the pick there. */
  const swaps = full && choice.max === 1;
  const canToggle = (id: string) => picks.includes(id) || ((!full || swaps) && nextIds.includes(id));
  const toggle = (id: string) => {
    if (!canToggle(id)) return;
    const at = picks.indexOf(id);
    const next = at >= 0 ? (inOrder ? picks.slice(0, at) : picks.filter((other) => other !== id)) : swaps ? [id] : [...picks, id];
    setHeld({ key, picks: next });
  };
  return { choice, key, picks, nextIds, canToggle, toggle, open: setOpenId };
}
