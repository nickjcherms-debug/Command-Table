import type { ActionView, CardInfo } from "../engine/types";

/** Values both Lorcana table layouts share. */
export const NONE: ReadonlySet<string> = new Set();
export const PENDING_FAMILIES = new Set<ActionView["family"]>(["chooseWhoGoesFirst", "resolveBag", "resolveEffect"]);

export function cardName(info: CardInfo | undefined, fallback: string): string {
  if (!info) return fallback;
  return info.version ? `${info.name} – ${info.version}` : info.name;
}

/** The engine's phases of a turn, in order. */
export const PHASES = ["beginning", "main", "end"];
