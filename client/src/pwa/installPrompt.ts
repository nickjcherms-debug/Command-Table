// The "Install app" offer. Chromium browsers (Android, ChromeOS, Windows, macOS)
// fire `beforeinstallprompt` once the site qualifies as an installable app; it
// can arrive before React mounts, so it is captured at startup and kept here.
// Browsers without the event (Safari, Firefox) install from their own menus,
// and the button explains how instead.
import { useSyncExternalStore } from "react";

import { isTauri } from "../services/platform";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallPlatform = "ios" | "android" | "desktop";

export interface InstallState {
  /** The browser can show its own install dialog now. */
  canPrompt: boolean;
  /** Running as the installed app (or the desktop/mobile app build). */
  installed: boolean;
  /** Which instructions fit when the browser has no install dialog. */
  platform: InstallPlatform;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installedThisVisit = false;
const listeners = new Set<() => void>();
let snapshot: InstallState | null = null;

function emit(): void {
  snapshot = null;
  for (const listener of listeners) listener();
}

/** Called once at startup, before anything renders. */
export function installInstallPromptCapture(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (event) => {
    // Keep the browser's mini-infobar away; the page offers install itself.
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installedThisVisit = true;
    emit();
  });
}

/** Whether the page is running as an installed app rather than in a browser tab. */
export function isRunningInstalled(): boolean {
  if (typeof window === "undefined") return false;
  if (isTauri()) return true;
  const standalone = ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"].some(
    (mode) => window.matchMedia?.(`(display-mode: ${mode})`).matches === true,
  );
  return standalone || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function detectPlatform(): InstallPlatform {
  const ua = navigator.userAgent;
  // iPadOS reports a Mac user agent; a touch screen tells them apart.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

function getSnapshot(): InstallState {
  snapshot ??= { canPrompt: deferred !== null, installed: installedThisVisit || isRunningInstalled(), platform: detectPlatform() };
  return snapshot;
}

const SERVER_STATE: InstallState = { canPrompt: false, installed: false, platform: "desktop" };

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const query = window.matchMedia?.("(display-mode: standalone)");
  query?.addEventListener("change", emit);
  return () => {
    listeners.delete(listener);
    query?.removeEventListener("change", emit);
  };
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_STATE);
}

/** Shows the browser's install dialog. The offer can be used once. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const offer = deferred;
  if (!offer) return "unavailable";
  deferred = null;
  emit();
  await offer.prompt();
  const { outcome } = await offer.userChoice;
  return outcome;
}
