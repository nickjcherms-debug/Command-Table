import { useEffect } from "react";
import { create } from "zustand";

/**
 * Full-screen match chrome shared by the hub games: the site header hides while
 * a table is up, controls fold into a corner drop-down, the log slides in from
 * the right edge, and the hand tucks to a peek at the bottom.
 */
export const useHudStore = create<{ immersive: number }>(() => ({ immersive: 0 }));

/** While mounted (and `active`), pages hide the site header so the table gets the whole screen. */
export function useImmersiveMatch(active = true): void {
  useEffect(() => {
    if (!active) return;
    useHudStore.setState((state) => ({ immersive: state.immersive + 1 }));
    return () => useHudStore.setState((state) => ({ immersive: state.immersive - 1 }));
  }, [active]);
}

export function useIsImmersive(): boolean {
  return useHudStore((state) => state.immersive > 0);
}
