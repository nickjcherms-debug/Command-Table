import type { BoardSection } from "./deckGrouping";

/** Drag-and-drop between the search results and the deck canvas's sections. */
export const DECK_CARD_DRAG_TYPE = "application/x-commandtable-deck-card";

export type DeckDragPayload =
  | { source: "deck"; section: "main" | "sideboard"; key: string }
  | { source: "search"; name: string };

/** Where a card was dropped: a main-deck section, or the sideboard/maybeboard. */
export type DeckDropTarget =
  | { kind: "section"; section: BoardSection }
  | { kind: "sideboard" };

export function writeDragPayload(transfer: DataTransfer, payload: DeckDragPayload): void {
  transfer.setData(DECK_CARD_DRAG_TYPE, JSON.stringify(payload));
  transfer.effectAllowed = payload.source === "search" ? "copy" : "move";
}

export function hasDragPayload(transfer: DataTransfer): boolean {
  return Array.from(transfer.types).includes(DECK_CARD_DRAG_TYPE);
}

/** The dragged card, or null for anything else dropped (files, text, other apps). */
export function readDragPayload(transfer: DataTransfer): DeckDragPayload | null {
  try {
    const value: unknown = JSON.parse(transfer.getData(DECK_CARD_DRAG_TYPE));
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    if (record.source === "search" && typeof record.name === "string") {
      return { source: "search", name: record.name };
    }
    if (record.source === "deck" && typeof record.key === "string"
      && (record.section === "main" || record.section === "sideboard")) {
      return { source: "deck", section: record.section, key: record.key };
    }
    return null;
  } catch {
    return null;
  }
}
