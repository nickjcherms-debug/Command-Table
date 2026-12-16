// Tablets play sideways. The installed app on a touch tablet locks itself to
// landscape (browsers only allow the lock in an installed or full-screen app);
// in a browser tab, `RotateTabletNotice` asks to turn the tablet instead.
// Phones are left alone: their layouts are built for holding them upright.
import { isRunningInstalled } from "./installPrompt";

/** The shorter screen side, in CSS pixels, from which a touch screen counts as a tablet. */
export const TABLET_MIN_SIDE = 600;

/** A touch screen of tablet size (an 11-inch tablet is about 800 by 1280). */
export function isTouchTablet(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches === true;
  return coarse && Math.min(window.screen.width, window.screen.height) >= TABLET_MIN_SIDE;
}

/** Locks the installed app to landscape on touch tablets; a refused lock changes nothing. */
export function lockTabletLandscape(): void {
  if (!isTouchTablet() || !isRunningInstalled()) return;
  const orientation = screen.orientation as ScreenOrientation & { lock?: (kind: "landscape") => Promise<void> };
  orientation?.lock?.("landscape").catch(() => {
    // Not allowed here (some browsers, some launch modes): the notice still asks.
  });
}
