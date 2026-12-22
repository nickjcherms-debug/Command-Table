import { useCallback, useSyncExternalStore } from "react";

import type { DeckView } from "./useDeckBuilder";

const VIEW_KEY = "phase-deck-builder-view";
const COLLAPSED_KEY = "phase-deck-builder-collapsed";
const VIEWS: readonly DeckView[] = ["grid", "stack", "list"];

/** The deck view the player last chose; Grid until they choose. */
export function readDeckView(): DeckView {
  const stored = localStorage.getItem(VIEW_KEY);
  return VIEWS.find((view) => view === stored) ?? "grid";
}

export function writeDeckView(view: DeckView): void {
  localStorage.setItem(VIEW_KEY, view);
}

// Collapsed section keys, shared by every view: collapsing Creatures in the
// grid also collapses it in the list.
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cached: ReadonlySet<string> = new Set();

function collapsedSnapshot(): ReadonlySet<string> {
  const raw = localStorage.getItem(COLLAPSED_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      cached = new Set(Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === "string") : []);
    } catch {
      cached = new Set();
    }
  }
  return cached;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCollapsedSections(): { isCollapsed: (key: string) => boolean; toggle: (key: string) => void } {
  const collapsed = useSyncExternalStore(subscribe, collapsedSnapshot);
  const toggle = useCallback((key: string) => {
    const next = new Set(collapsedSnapshot());
    if (!next.delete(key)) next.add(key);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
    listeners.forEach((listener) => listener());
  }, []);
  return { isCollapsed: useCallback((key: string) => collapsed.has(key), [collapsed]), toggle };
}

// Wide-screen drawers: the search drop-down (closed until opened, so cards get
// the room) and the spellbook strip along the bottom (open on tall screens until closed).
const SEARCH_OPEN_KEY = "phase-deck-builder-search-open";
const SPELLBOOK_OPEN_KEY = "phase-deck-builder-spellbook-open";

function readOpen(key: string, fallback: boolean): boolean {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? fallback : stored === "1";
  } catch {
    return fallback;
  }
}

function writeOpen(key: string, open: boolean): void {
  try {
    localStorage.setItem(key, open ? "1" : "0");
  } catch {
    // Storage unavailable: the choice lasts until the page closes.
  }
}

export const readSearchOpen = () => readOpen(SEARCH_OPEN_KEY, false);
export const writeSearchOpen = (open: boolean) => writeOpen(SEARCH_OPEN_KEY, open);
// Short screens start with the strip folded: open, it would leave no room for cards.
const SHORT_SCREEN = 900;
export const readSpellbookOpen = () => readOpen(SPELLBOOK_OPEN_KEY, window.innerHeight >= SHORT_SCREEN);
export const writeSpellbookOpen = (open: boolean) => writeOpen(SPELLBOOK_OPEN_KEY, open);
