import { usePreferencesStore } from "../../stores/preferencesStore.ts";

/** A card lighting up from within: a colored glow that swells and fades on the
 *  card element itself, so it follows the card through layout changes. Used
 *  when a card's ability is activated or triggers. Skipped under reduced motion
 *  and when animations are off. `color` is `#rrggbb`. */
export function pulseCard(
  element: HTMLElement | null,
  color: string,
  durationMs = 520,
  delayMs = 0,
): void {
  if (!element || typeof element.animate !== "function") return;
  const speed = usePreferencesStore.getState().animationSpeedMultiplier;
  if (!(speed > 0)) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  element.animate(
    [
      { boxShadow: `0 0 0 0 ${color}00`, filter: "brightness(1)" },
      { boxShadow: `0 0 18px 6px ${color}cc`, filter: "brightness(1.3)", offset: 0.35 },
      { boxShadow: `0 0 0 0 ${color}00`, filter: "brightness(1)" },
    ],
    { delay: delayMs, duration: durationMs * Math.min(speed, 1), easing: "ease-out" },
  );
}

/** The battlefield element for an object, or its grouped stack. */
export function findCardElement(objectId: number): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>(`[data-object-id="${objectId}"]`) ??
    document.querySelector<HTMLElement>(`[data-grouped-ids~="${objectId}"]`)
  );
}
