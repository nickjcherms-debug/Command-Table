import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { deckEntryKey, type DeckEntry } from "../../services/deckParser";
import type { UnsupportedCard } from "../../services/deckCompatibility";
import { printingLabel, repeatedEntryNames, type GroupAccent } from "./deckGrouping";

import { CardEntryRow } from "./CardEntryRow";
import type { CardHoverHandler } from "./hoverPreview";
import { useCollapsedSections } from "./deckBuilderPrefs";

function totalCards(entries: DeckEntry[]): number {
  return entries.reduce((sum, e) => sum + e.count, 0);
}

export interface MoveListProps {
  section: "main" | "sideboard";
  title: string;
  entries: DeckEntry[];
  onMove: (entry: DeckEntry, from: "main" | "sideboard") => void;
  /** Optional — when omitted, rows render without a `-` remove button. See
   *  `CardEntryRowProps.onRemove`. */
  onRemove?: (entry: DeckEntry, section: "main" | "sideboard") => void;
  /** Forwarded to each row. See `CardEntryRowProps.onIncrement`. */
  onIncrement?: (entry: DeckEntry, section: "main" | "sideboard") => void;
  /** Forwarded to each row. See `CardEntryRowProps.canIncrement`. */
  canIncrement?: (name: string) => boolean;
  onCardHover?: CardHoverHandler;
  unsupportedMap?: Map<string, UnsupportedCard>;
  /** Render the section even when it has zero entries, showing `emptyHint`.
   *  Used for the always-visible sideboard target in the deck editor. */
  alwaysShow?: boolean;
  emptyHint?: string;
  /** Format-specific warning displayed below the title (e.g. "Sideboard
   *  exceeds 15-card limit"). */
  warning?: string;
  onChooseArt?: (entry: DeckEntry, section: "main" | "sideboard", x: number, y: number) => void;
  /** Forwarded to each row. See `CardEntryRowProps.onSetAsCommander`. */
  onSetAsCommander?: (entry: DeckEntry) => void;
  isCommanderEligible?: (name: string) => boolean;
  /** Forwarded to each row. Defaults to "compact", but every current call site
   *  passes "comfortable" — hover-revealed controls are unreachable on touch.
   *  See `CardEntryRowProps`. */
  density?: "comfortable" | "compact";
  /** Forwarded to each row's alternate-art badge. See `CardEntryRowProps`. */
  onOpenArtPicker?: (entry: DeckEntry, section: "main" | "sideboard", launcher: HTMLButtonElement) => void;
  /** Forwarded to each row's move button as the destination label. See
   *  `CardEntryRowProps.moveTargetLabel`. */
  moveTargetLabel?: string;
  /** When set, the header collapses the section; the choice is saved under this key. */
  collapseKey?: string;
  /** Optional per-section header accent (leading bar + title tint). Omitted by
   *  the flat sideboard/BO3-modal lists, which keep the plain gray header. */
  accent?: GroupAccent;
  /** Forwarded to each row. See `CardEntryRowProps.onOpenDetails`. */
  onOpenDetails?: (entry: DeckEntry, section: "main" | "sideboard") => void;
  /** A small marker after each row's name (label, owned). */
  renderBadge?: (entry: DeckEntry) => ReactNode;
}

export function MoveList({
  section,
  title,
  entries,
  onMove,
  onRemove,
  onIncrement,
  canIncrement,
  onCardHover,
  unsupportedMap,
  alwaysShow = false,
  emptyHint,
  warning,
  onChooseArt,
  onSetAsCommander,
  isCommanderEligible,
  density = "compact",
  onOpenArtPicker,
  moveTargetLabel,
  accent,
  collapseKey,
  onOpenDetails,
  renderBadge,
}: MoveListProps) {
  const { t } = useTranslation("deck-builder");
  const { isCollapsed, toggle } = useCollapsedSections();
  if (entries.length === 0 && !alwaysShow) return null;
  const count = totalCards(entries);
  const repeatedNames = repeatedEntryNames(entries);
  const collapsed = collapseKey !== undefined && isCollapsed(collapseKey);
  const header = (
    <>
      <span className={`flex items-center gap-1.5 ${accent ? accent.text : ""}`}>
        {collapseKey && <span aria-hidden="true" className="w-3 text-ember">{collapsed ? "▸" : "▾"}</span>}
        {accent && (
          <span className={`h-3 w-1 shrink-0 rounded-full ${accent.bar}`} aria-hidden="true" />
        )}
        {title}
      </span>
      <span>({count})</span>
    </>
  );

  return (
    <div className="mb-2">
      {collapseKey ? (
        <button
          type="button"
          onClick={() => toggle(collapseKey)}
          aria-expanded={!collapsed}
          className="mb-1 flex min-h-8 w-full items-center justify-between rounded text-xs font-semibold uppercase text-gray-500 hover:text-ember-text"
        >
          {header}
        </button>
      ) : (
        <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase text-gray-500">{header}</div>
      )}
      {warning && (
        <div
          className="mb-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200"
          role="alert"
        >
          {warning}
        </div>
      )}
      {collapsed ? null : entries.length === 0 ? (
        <div className="rounded border border-dashed border-white/10 px-2 py-1.5 text-xs italic text-gray-500">
          {emptyHint ?? t("moveList.empty")}
        </div>
      ) : (
        entries.map((entry) => (
          <CardEntryRow
            key={deckEntryKey(entry)}
            entry={entry}
            printingLabel={printingLabel(entry, repeatedNames, t)}
            section={section}
            onMove={onMove}
            onRemove={onRemove}
            onIncrement={onIncrement}
            canIncrement={canIncrement}
            onCardHover={onCardHover}
            unsupported={unsupportedMap?.get(entry.name)}
            onChooseArt={onChooseArt}
            onSetAsCommander={onSetAsCommander}
            isCommanderEligible={isCommanderEligible}
            density={density}
            onOpenArtPicker={onOpenArtPicker}
            moveTargetLabel={moveTargetLabel}
            onOpenDetails={onOpenDetails}
            badge={renderBadge?.(entry)}
          />
        ))
      )}
    </div>
  );
}

