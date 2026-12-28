import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useCardImage } from "../../hooks/useCardImage";
import { getCardImageSrcSetProps } from "../card/cardImageSrcSet.ts";
import { resolveOracleIdSync } from "../../services/scryfall";
import { deckEntryKey, type DeckEntry, type ParsedDeck } from "../../services/deckParser";
import type { ScryfallCard } from "../../services/scryfall";
import { usePreferencesStore } from "../../stores/preferencesStore";
import type { GameFormat } from "../../adapter/types";
import { DeckCardContextMenu } from "./DeckCardContextMenu";
import { PrintingPickerModal } from "./PrintingPickerModal";
import { mouseHoverPreview, type CardHoverHandler } from "./hoverPreview";
<<<<<<< ours
import { boardSectionFor, boardSectionOrder, commanderRowKey, deckCardSelectionKey, isCurrentDeckCardTarget, type BoardGroupMode, type BoardSection, type CommanderTarget, groupAccent, printingLabel, repeatedEntryNames, useDeckCardMenuTrigger, useDeckEntryPrinting, useHasAlternatePrintings, type ChangeDeckCardPrinting, type DeckCardTarget, type DeckGroup, type GroupAccent } from "./deckGrouping";
import { EMPTY_ORGANIZER, type DeckCardMeta, type DeckOrganizer } from "../../services/deckOrganizer";
import { hasDragPayload, readDragPayload, writeDragPayload, type DeckDragPayload, type DeckDropTarget } from "./deckDragData";
import { CardMetaBadges } from "./CardMetaBadges";
=======
import { commanderRowKey, isCurrentDeckCardTarget, type CommanderTarget, groupAccent, groupKey, groupRank, printingLabel, repeatedEntryNames, useCardOracleId, useDeckCardMenuTrigger, useDeckEntryPrinting, useHasAlternatePrintings, type ChangeDeckCardPrinting, type DeckCardTarget, type DeckGroup, type GroupMode } from "./deckGrouping";
>>>>>>> theirs
import { isMaybeboardPolicy, useSideboardPolicy } from "./useSideboardPolicy";
import { useCollapsedSections } from "./deckBuilderPrefs";

interface DeckStackProps {
  deck: ParsedDeck;
  commanders: string[];
  commanderTargets?: CommanderTarget[];
  onOpenCommanderPicker?: (target: CommanderTarget, launcher: HTMLButtonElement) => void;
  onSetAsCommander?: (entry: DeckEntry) => void;
  isCommanderEligible?: (name: string) => boolean;
  cardDataCache: Map<string, ScryfallCard>;
  onAddCard: (entry: DeckEntry) => void;
  /** CR 100.2a: engine-resolved copy-limit predicate — disables the `+` on a
   *  card already at its ceiling for this format. */
  canAddCard: (name: string) => boolean;
  onRemoveCard: (entry: DeckEntry, section: "main" | "sideboard") => void;
  onMoveCard: (entry: DeckEntry, from: "main" | "sideboard") => void;
  onRemoveCommander: (card: string | CommanderTarget) => void;
  onCardHover?: CardHoverHandler;
  /** Deck format — resolves the sideboard policy so the second section
   *  is labelled "Sideboard" or "Maybeboard" consistently with the list view. */
  format?: GameFormat;
  /** Whether the main deck is sub-grouped by card type, color or category. */
  groupMode: BoardGroupMode;
  /** The deck's categories and per-card labels, owned flags and notes. */
  organizer?: DeckOrganizer;
  /** "stack": overlapping columns, one per section (Archidekt). "grid": tiles. */
  layout?: "stack" | "grid";
  /** Opens the card-details window. */
  onOpenDetails?: (target: DeckCardTarget) => void;
  /** Multi-select: when set, tapping a card toggles it instead. */
  selectedKeys?: ReadonlySet<string>;
  onToggleSelect?: (target: Exclude<DeckCardTarget, CommanderTarget>) => void;
  /** A card dragged from the deck or the search results onto a section. */
  onDropCard?: (target: DeckDropTarget, payload: DeckDragPayload) => void;
  /** Removes a custom category from the deck (its cards keep their other ones). */
  onDeleteCategory?: (category: string) => void;
  onChangePrinting?: ChangeDeckCardPrinting;
  onResetPrinting?: (target: DeckCardTarget) => void;
  /** Stable deck surface restored after the nested printing picker closes. */
  pickerReturnFocusRef?: RefObject<HTMLElement | SVGElement | null>;
}

type DeckStackSection = "commander" | "main" | "sideboard";

interface DeckStackItem extends DeckEntry {
  section: DeckStackSection;
  boardSection: BoardSection | null;
  meta?: DeckCardMeta;
  sortKey: [number, number, string];
  scryfallId?: string;
  printingLabel?: string;
  commanderTarget?: CommanderTarget;
}

interface DeckStackGroup {
  key: string;
  /** Display title; null for an untitled lane body. */
  title: string | null;
  accent?: GroupAccent;
  entries: DeckStackItem[];
  dropTarget?: DeckDropTarget;
}

const CARD_HEIGHT = 156;
const CARD_WIDTH = 112;
/** The strip of each card left showing in an overlapping stack column. */
const STACK_PEEK = 28;

function sortDeckStackItems(items: DeckStackItem[]): DeckStackItem[] {
  const next = [...items];
  next.sort((left, right) => {
    const [leftRank, leftCmc, leftName] = left.sortKey;
    const [rightRank, rightCmc, rightName] = right.sortKey;
    if (leftRank !== rightRank) return leftRank - rightRank;
    if (leftCmc !== rightCmc) return leftCmc - rightCmc;
    return leftName.localeCompare(rightName);
  });
  return next;
}

function createDeckStackItems(
  deck: ParsedDeck,
  commanders: string[],
  commanderTargets: CommanderTarget[] | undefined,
  cardDataCache: Map<string, ScryfallCard>,
  mode: BoardGroupMode,
  organizer: DeckOrganizer,
  translate: Parameters<typeof printingLabel>[2],
  groupLabel: (group: DeckGroup) => string,
): Record<DeckStackSection, DeckStackItem[]> {
  const commandersItems: DeckStackItem[] = [];
  const slots = commanderTargets
    ? commanderTargets.map((target) => ({ entry: target.entry, target }))
    : commanders.map((name) => ({ entry: { count: 1, name }, target: undefined }));
  for (const { entry, target } of slots) {
    const { name } = entry;
    const card = cardDataCache.get(name);
    commandersItems.push({
      ...entry,
      commanderTarget: target,
      printingLabel: printingLabel(entry, new Set(), translate, true),
      scryfallId: card?.id,
      section: "commander",
      boardSection: null,
      meta: organizer.cards[name],
      sortKey: [0, card?.cmc ?? 0, name.toLowerCase()],
    });
  }

  const mainItems: DeckStackItem[] = [];
  const mainRepeatedNames = repeatedEntryNames(deck.main);
  for (const entry of deck.main) {
    const card = cardDataCache.get(entry.name);
    const boardSection = boardSectionFor(mode, card, entry.name, organizer, groupLabel);
    mainItems.push({
      ...entry,
      scryfallId: card?.id,
      printingLabel: printingLabel(entry, mainRepeatedNames, translate),
      section: "main",
      boardSection,
      meta: organizer.cards[entry.name],
      sortKey: [boardSection.rank, card?.cmc ?? 0, entry.name.toLowerCase()],
    });
  }

  const sideboardItems: DeckStackItem[] = [];
  const sideboardRepeatedNames = repeatedEntryNames(deck.sideboard);
  for (const entry of deck.sideboard) {
    const card = cardDataCache.get(entry.name);
    const boardSection = boardSectionFor(mode, card, entry.name, organizer, groupLabel);
    sideboardItems.push({
      ...entry,
      scryfallId: card?.id,
      printingLabel: printingLabel(entry, sideboardRepeatedNames, translate),
      section: "sideboard",
      boardSection,
      meta: organizer.cards[entry.name],
      sortKey: [boardSection.rank, card?.cmc ?? 0, entry.name.toLowerCase()],
    });
  }

  return {
    commander: sortDeckStackItems(commandersItems),
    main: sortDeckStackItems(mainItems),
    sideboard: sortDeckStackItems(sideboardItems),
  };
}

function totalCards(entries: DeckEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.count, 0);
}

/**
 * The main deck's sections in display order. Custom categories show even when
 * empty, so a new category is a drop target before it holds any card.
 */
function buildGroups(entries: DeckStackItem[], order: readonly BoardSection[]): DeckStackGroup[] {
  const bySection = new Map<string, DeckStackItem[]>();
  for (const entry of entries) {
    if (!entry.boardSection) continue;
    const bucket = bySection.get(entry.boardSection.key);
    if (bucket) bucket.push(entry);
    else bySection.set(entry.boardSection.key, [entry]);
  }
  return order
    .filter((section) => bySection.has(section.key) || section.category !== undefined)
    .map((section) => ({
      key: `group-${section.key}`,
      title: section.label,
      accent: section.accent,
      entries: bySection.get(section.key) ?? [],
      dropTarget: { kind: "section", section },
    }));
}

function DeckStackCard({
  item,
  zIndex,
  className,
  canAdd,
  isMaybeboard,
  onAddCard,
  onRemoveCard,
  onMoveCard,
  onRemoveCommander,
  onCardHover,
  onContextMenu,
  onOpenCommanderPicker,
  onSetAsCommander,
  onOpenDetails,
  selected,
  onToggleSelect,
  draggable,
}: {
  item: DeckStackItem;
  zIndex?: number;
  className?: string;
  canAdd: boolean;
  isMaybeboard: boolean;
  onAddCard: (entry: DeckEntry) => void;
  onRemoveCard: (entry: DeckEntry, section: "main" | "sideboard") => void;
  onMoveCard: (entry: DeckEntry, from: "main" | "sideboard") => void;
  onRemoveCommander: (card: string | CommanderTarget) => void;
  onCardHover?: CardHoverHandler;
  onContextMenu?: (item: DeckStackItem, x: number, y: number) => void;
  onOpenCommanderPicker?: DeckStackProps["onOpenCommanderPicker"];
  onSetAsCommander?: DeckStackProps["onSetAsCommander"];
  onOpenDetails?: DeckStackProps["onOpenDetails"];
  /** Defined while multi-select is on: whether this card is selected. */
  selected?: boolean;
  onToggleSelect?: DeckStackProps["onToggleSelect"];
  draggable?: boolean;
}) {
  const { t } = useTranslation("deck-builder");
  const { oracleId, scryfallId } = useDeckEntryPrinting(item);
  const target: DeckCardTarget | undefined = item.section === "commander"
    ? item.commanderTarget
    : { entry: item, section: item.section };
  const selecting = selected !== undefined && item.section !== "commander";
  const { src, isLoading, rungs, advanceFailedSource } = useCardImage(item.name, {
    size: "normal", sourcePrinting: item.sourcePrinting, scryfallId,
  });
  const hasAlternates = useHasAlternatePrintings(oracleId);
  const isCommander = item.section === "commander";
  const hoverInfo = {
    name: item.name,
    scryfallId: scryfallId ?? (isCommander && item.sourcePrinting ? undefined : item.scryfallId),
    sourcePrinting: item.sourcePrinting,
  };
  const showAddButton = item.section === "main";
  // Same-name tiles differ only by printing, so their controls name it too.
  const controlName = item.printingLabel ? `${item.name} (${item.printingLabel})` : item.name;
  const removeLabel =
    item.section === "commander"
      ? t("stack.removeCommander", { name: item.name })
      : t("stack.removeOne", { name: controlName });
  // The commander isn't part of the main/maybeboard partition, so it has no
  // move target. Main cards move out to the sideboard/maybeboard; second-section
  // cards move back to main — the destination is shown on the button label so
  // it's explicit on touch (where the title tooltip is invisible).
  const showMove = item.section !== "commander";
  const moveTargetLabel =
    item.section === "main"
      ? isMaybeboard
        ? t("stack.maybeboardName")
        : t("stack.sideboardName")
      : t("stack.mainName");

  // Buttons stop propagation so tapping +/-/move doesn't also fire the
  // card-body tap-to-preview (the controls sit on top of the card).
  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (item.section === "commander") {
      onRemoveCommander(item.commanderTarget ?? item.name);
      return;
    }
    onRemoveCard(item, item.section);
  };

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canAdd) return;
    onAddCard(item);
  };

  const handleMove = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (item.section === "commander") return;
    onMoveCard(item, item.section);
  };

  const menuTrigger = useDeckCardMenuTrigger(onContextMenu && ((x, y) => onContextMenu(item, x, y)));

  return (
    <div
      className={`relative ${onCardHover ? "cursor-pointer" : ""} ${className ?? ""}`}
      data-card-name={isCommander ? item.name.toLowerCase() : undefined}
      data-commander-row={isCommander ? "" : undefined}
      style={{ zIndex, width: CARD_WIDTH }}
      draggable={draggable}
      onDragStart={draggable && item.section !== "commander" ? (event) => {
        writeDragPayload(event.dataTransfer, { source: "deck", section: item.section as "main" | "sideboard", key: deckEntryKey(item) });
      } : undefined}
      // A tap toggles the card while selecting, else opens its details (or, with
      // no details window, previews it); hover previews on mouse (guarded so the
      // touch-compat mouseleave can't tear down the overlay the tap just opened).
      onClick={() => {
        if (menuTrigger.firedRef.current) return;
        if (selecting && item.section !== "commander") onToggleSelect?.({ entry: item, section: item.section });
        else if (onOpenDetails && target) onOpenDetails(target);
        else onCardHover?.(hoverInfo);
      }}
      {...mouseHoverPreview(onCardHover, hoverInfo)}
      {...menuTrigger.handlers}
    >
      <div
        className={`group relative overflow-hidden rounded-xl bg-black/35 shadow-[0_16px_36px_rgba(0,0,0,0.32)] ${
          isCommander
            ? "border-2 border-fuchsia-300/80 ring-2 ring-fuchsia-500/40"
            : selected
              ? "border-2 border-sky-300 ring-2 ring-sky-400/60"
              : "border border-white/12"
        }`}
      >
        {selecting && (
          <input
            type="checkbox"
            checked={selected}
            onClick={(event) => event.stopPropagation()}
            onChange={() => { if (item.section !== "commander") onToggleSelect?.({ entry: item, section: item.section }); }}
            aria-label={t("organizer.selectCard", { name: controlName })}
            className="absolute bottom-2 left-2 z-20 h-5 w-5 accent-sky-400"
          />
        )}
        <div className="absolute left-2 top-2 z-10 flex items-center gap-1">
          <span className="rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-white">
            {item.count}x
          </span>
          {isCommander && (
            <span className="rounded-full bg-fuchsia-200/95 px-2 py-0.5 text-[10px] font-bold text-fuchsia-950">
              {t("stack.commanderBadge")}
            </span>
          )}
          <CardMetaBadges meta={item.meta} />
          {hasAlternates && (item.commanderTarget && onOpenCommanderPicker ? (
            <button
              type="button"
              aria-label={t("card.chooseArtFor", { name: item.name })}
              title={t("card.alternateArtTap")}
              className="rounded-full bg-sky-500/70 px-1.5 py-0.5 text-[10px] text-sky-50"
              onClick={(event) => {
                event.stopPropagation();
                if (item.commanderTarget) onOpenCommanderPicker(item.commanderTarget, event.currentTarget);
              }}
            >
              ✦
            </button>
          ) : (
            <span
              className="rounded-full bg-sky-500/70 px-1.5 py-0.5 text-[10px] text-sky-50"
              title={t("card.alternateArtRightClick")}
            >
              ✦
            </span>
          ))}
        </div>
        {/* Quantity controls are always visible (not hover-gated) so they're
            usable on touch, where :hover never fires. */}
        {showAddButton && (
          <button
            onClick={handleAdd}
            disabled={!canAdd}
            className="absolute right-10 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/78 text-sm font-bold text-emerald-300 transition hover:bg-emerald-500/85 hover:text-white disabled:cursor-not-allowed disabled:text-slate-500 disabled:hover:bg-black/78"
            aria-label={canAdd ? t("stack.addOne", { name: controlName }) : t("stack.copyLimit", { name: controlName })}
            title={canAdd ? t("stack.addOne", { name: controlName }) : t("stack.copyLimit", { name: controlName })}
          >
            +
          </button>
        )}
        {onOpenDetails && target && !selecting && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onOpenDetails(target);
            }}
            className="sr-only focus:not-sr-only focus:absolute focus:bottom-2 focus:left-2 focus:z-20 focus:rounded-full focus:bg-black/80 focus:px-2 focus:py-1 focus:text-[10px] focus:text-white"
          >
            {t("organizer.openDetails", { name: controlName })}
          </button>
        )}
        <button
          onClick={handleRemove}
          className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/78 text-sm font-bold text-red-300 transition hover:bg-red-500/85 hover:text-white"
          aria-label={removeLabel}
          title={removeLabel}
        >
          -
        </button>
        {onSetAsCommander && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onSetAsCommander(item);
            }}
            className="absolute bottom-10 right-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/78 text-sm font-bold text-purple-300 transition hover:bg-purple-500/85 hover:text-white"
            aria-label={t("card.makeCommander", { name: controlName })}
            title={t("card.makeCommanderTitle")}
          >
            ♛
          </button>
        )}
        {isLoading || !src ? (
          <div
            className="animate-pulse bg-slate-800"
            style={{ height: CARD_HEIGHT, width: CARD_WIDTH }}
          />
        ) : (
          <img
            src={src}
            {...getCardImageSrcSetProps(src, rungs)}
            alt={item.name}
            draggable={false}
            onError={() => advanceFailedSource?.(src)}
            className="object-cover"
            style={{ height: CARD_HEIGHT, width: CARD_WIDTH }}
          />
        )}
        {/* The overlay is pointer-events-none so the card body stays tappable
            for preview; the move pill re-enables pointer events for itself. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end gap-1 bg-gradient-to-t from-black via-black/70 to-transparent px-2 pb-2 pt-8">
          <div className="min-w-0 flex-1 text-[11px] font-medium text-white">
            <div className="truncate">{item.name}</div>
            {item.printingLabel && <div className="whitespace-nowrap text-[9px] text-slate-400">{item.printingLabel}</div>}
          </div>
          {showMove && (
            <button
              type="button"
              onClick={handleMove}
              className="pointer-events-auto inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-black/78 px-2 py-1 text-[10px] font-semibold text-sky-300 transition hover:bg-sky-500/85 hover:text-white"
              aria-label={t("card.moveToTarget", { name: controlName, target: moveTargetLabel })}
              title={t("card.moveToTarget", { name: controlName, target: moveTargetLabel })}
            >
              <span aria-hidden="true">→</span>
              {moveTargetLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function DeckStackSectionLane({
  title,
  badge,
  entries,
  emptyLabel,
  sectionOrder,
  extraGroups,
  isMaybeboard,
  layout,
  onAddCard,
  canAddCard,
  onRemoveCard,
  onMoveCard,
  onRemoveCommander,
  onCardHover,
  onContextMenu,
  onOpenCommanderPicker,
  onSetAsCommander,
  isCommanderEligible,
  onOpenDetails,
  selectedKeys,
  onToggleSelect,
  onDropCard,
  onDeleteCategory,
}: {
  title: string;
  badge: string;
  entries: DeckStackItem[];
  emptyLabel: string;
  /** Splits the lane into sections in this order; omitted = one untitled body. */
  sectionOrder?: readonly BoardSection[];
  /** Extra groups rendered after the main groups (e.g. Sideboard appended
   *  to the Main Deck lane below the Lands subsection). */
  extraGroups?: DeckStackGroup[];
  isMaybeboard: boolean;
  layout: "stack" | "grid";
  onAddCard: (entry: DeckEntry) => void;
  canAddCard: (item: DeckStackItem) => boolean;
  onRemoveCard: (entry: DeckEntry, section: "main" | "sideboard") => void;
  onMoveCard: (entry: DeckEntry, from: "main" | "sideboard") => void;
  onRemoveCommander: (card: string | CommanderTarget) => void;
  onCardHover?: CardHoverHandler;
  onContextMenu?: (item: DeckStackItem, x: number, y: number) => void;
  onOpenCommanderPicker?: DeckStackProps["onOpenCommanderPicker"];
  onSetAsCommander?: DeckStackProps["onSetAsCommander"];
  isCommanderEligible?: DeckStackProps["isCommanderEligible"];
  onOpenDetails?: DeckStackProps["onOpenDetails"];
  selectedKeys?: ReadonlySet<string>;
  onToggleSelect?: DeckStackProps["onToggleSelect"];
  onDropCard?: DeckStackProps["onDropCard"];
  onDeleteCategory?: DeckStackProps["onDeleteCategory"];
}) {
  const { t } = useTranslation("deck-builder");
  const groups = useMemo(() => {
    const base: DeckStackGroup[] = sectionOrder
      ? buildGroups(entries, sectionOrder)
      : [{ key: "all", title: null, entries }];
    return extraGroups && extraGroups.length > 0 ? [...base, ...extraGroups] : base;
  }, [entries, sectionOrder, extraGroups]);
  const [dropHover, setDropHover] = useState<string | null>(null);
  const { isCollapsed, toggle } = useCollapsedSections();

  const dropProps = (group: DeckStackGroup) => {
    const target = group.dropTarget;
    if (!onDropCard || !target) return {};
    return {
      onDragOver: (event: React.DragEvent) => {
        if (!hasDragPayload(event.dataTransfer)) return;
        event.preventDefault();
        if (dropHover !== group.key) setDropHover(group.key);
      },
      onDragLeave: (event: React.DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropHover(null);
      },
      onDrop: (event: React.DragEvent) => {
        setDropHover(null);
        const payload = readDragPayload(event.dataTransfer);
        if (!payload) return;
        event.preventDefault();
        onDropCard(target, payload);
      },
    };
  };

  const renderCard = (item: DeckStackItem, itemIndex: number, group: DeckStackGroup) => {
    const selectable = selectedKeys && item.section !== "commander";
    return (
      <DeckStackCard
        key={item.commanderTarget ? commanderRowKey(item.commanderTarget) : `${item.section}:${deckEntryKey(item)}`}
        item={item}
        zIndex={layout === "grid" ? group.entries.length - itemIndex : undefined}
        className={layout === "stack"
          ? `shrink-0 transition-[margin] duration-150 first:mt-0 [&:hover+div]:!-mt-3 [&:focus-within+div]:!-mt-3`
          : undefined}
        canAdd={canAddCard(item)}
        isMaybeboard={isMaybeboard}
        onAddCard={onAddCard}
        onRemoveCard={onRemoveCard}
        onMoveCard={onMoveCard}
        onRemoveCommander={onRemoveCommander}
        onCardHover={onCardHover}
        onContextMenu={onContextMenu}
        onOpenCommanderPicker={onOpenCommanderPicker}
        onSetAsCommander={item.section === "main" && isCommanderEligible?.(item.name) ? onSetAsCommander : undefined}
        onOpenDetails={onOpenDetails}
        selected={selectable && item.section !== "commander"
          ? selectedKeys.has(deckCardSelectionKey(item.section, item))
          : undefined}
        onToggleSelect={onToggleSelect}
        draggable={Boolean(onDropCard) && item.section !== "commander"}
      />
    );
  };

  const groupHeader = (group: DeckStackGroup) => {
    if (group.title === null) return null;
    const accent = group.accent ?? groupAccent("");
    const category = group.dropTarget?.kind === "section" ? group.dropTarget.section.category : undefined;
    return (
      <div className="mb-3 flex items-center gap-3">
        <span className={`h-3.5 w-1 shrink-0 rounded-full ${accent.bar}`} aria-hidden="true" />
        <button
          type="button"
          onClick={() => toggle(group.key)}
          aria-expanded={!isCollapsed(group.key)}
          className={`flex min-h-6 min-w-0 items-center gap-1.5 truncate text-[0.68rem] font-semibold uppercase tracking-[0.22em] hover:brightness-125 ${accent.text}`}
        >
          <span aria-hidden="true" className="text-ember">{isCollapsed(group.key) ? "▸" : "▾"}</span>
          <span className="truncate">{group.title}</span>
        </button>
        <div className="h-px flex-1 bg-white/8" />
        <div className="shrink-0 text-[11px] text-slate-500">
          {t("stack.groupCards", {
            count: group.entries.reduce<number>((sum, entry) => sum + entry.count, 0),
          })}
        </div>
        {category !== undefined && onDeleteCategory && (
          <button
            type="button"
            onClick={() => onDeleteCategory(category)}
            aria-label={t("organizer.deleteCategory", { category })}
            title={t("organizer.deleteCategory", { category })}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-red-500/30 hover:text-white"
          >
            ×
          </button>
        )}
      </div>
    );
  };

  const dropRing = (group: DeckStackGroup) =>
    dropHover === group.key ? "rounded-[14px] bg-sky-500/10 outline outline-2 outline-dashed outline-sky-400/70" : "";

  return (
    <section className="flex min-w-0 flex-col rounded-[20px] border border-white/8 bg-black/14 px-3 py-3">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm font-semibold text-white">{title}</div>
        <span className="rounded-full border border-white/10 bg-black/20 px-2 py-1 text-[11px] text-slate-300">
          {badge}
        </span>
      </div>

      {groups.length === 0 || (groups.every((group) => group.entries.length === 0) && !groups.some((group) => group.dropTarget)) ? (
        <div className="flex min-h-[180px] items-center justify-center rounded-[16px] border border-dashed border-white/10 bg-black/10 text-sm text-slate-500">
          {emptyLabel}
        </div>
      ) : layout === "stack" ? (
        // Archidekt-style: one column per section, cards overlapping so each
        // shows its top strip; hovering or focusing a card slides the rest down.
        <div className="flex flex-wrap items-start gap-4 pb-1">
          {groups.map((group) => (
            <div
              key={group.key}
              data-deck-section={group.key}
              className={`flex flex-col p-1 ${dropRing(group)}`}
              style={{ width: CARD_WIDTH + 8 }}
              {...dropProps(group)}
            >
              {groupHeader(group)}
              {isCollapsed(group.key) ? null : group.entries.length === 0 ? (
                <div
                  className="flex items-center justify-center rounded-xl border border-dashed border-white/12 px-2 text-center text-[11px] text-slate-500"
                  style={{ height: CARD_HEIGHT / 2 }}
                >
                  {t("organizer.dropHere")}
                </div>
              ) : (
                <div className="flex flex-col [&>div:not(:first-child)]:-mt-[var(--stack-overlap)]" style={{ ["--stack-overlap" as string]: `${CARD_HEIGHT - STACK_PEEK}px` }}>
                  {group.entries.map((item, itemIndex) => renderCard(item, itemIndex, group))}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="pb-1">
          <div className="flex min-w-0 flex-col gap-6">
            {groups.map((group, groupIndex) => (
              <div
                key={group.key}
                data-deck-section={group.key}
                className={`${groupIndex > 0 ? "pt-1" : ""} ${dropRing(group)}`}
                {...dropProps(group)}
              >
                {groupHeader(group)}
                {isCollapsed(group.key) ? null : group.entries.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/12 px-3 py-4 text-center text-[11px] text-slate-500">
                    {t("organizer.dropHere")}
                  </div>
                ) : (
                  <div
                    className="grid justify-start gap-4"
                    style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${CARD_WIDTH}px, ${CARD_WIDTH}px))` }}
                  >
                    {group.entries.map((item, itemIndex) => renderCard(item, itemIndex, group))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function DeckStack({
  deck,
  commanders,
  commanderTargets,
  onOpenCommanderPicker,
  onSetAsCommander,
  isCommanderEligible,
  cardDataCache,
  onAddCard,
  canAddCard,
  onRemoveCard,
  onMoveCard,
  onRemoveCommander,
  onCardHover,
  format,
  groupMode,
  onChangePrinting,
  onResetPrinting,
  pickerReturnFocusRef,
  organizer = EMPTY_ORGANIZER,
  layout = "grid",
  onOpenDetails,
  selectedKeys,
  onToggleSelect,
  onDropCard,
  onDeleteCategory,
}: DeckStackProps) {
  const { t } = useTranslation("deck-builder");
  const isMaybeboard = isMaybeboardPolicy(useSideboardPolicy(format));
  const groupLabel = useCallback((group: DeckGroup) => t(`stack.${group}`), [t]);
  const sections = useMemo(
    () => createDeckStackItems(deck, commanders, commanderTargets, cardDataCache, groupMode, organizer, t, groupLabel),
    [deck, commanders, commanderTargets, cardDataCache, groupMode, organizer, t, groupLabel],
  );
  const sectionOrder = useMemo(
    () => boardSectionOrder(groupMode, organizer, groupLabel),
    [groupMode, organizer, groupLabel],
  );
  const mainDeckCount = totalCards(deck.main) + sections.commander.length;
  const sideboardCount = totalCards(deck.sideboard);
  const hasCards =
    sections.commander.length > 0
    || sections.main.length > 0
    || sections.sideboard.length > 0;
  // CR 100.2a: only main-deck lanes carry a `+`, and only up to the card's
  // engine-resolved copy ceiling for this format.
  const canAddStackCard = useCallback(
    (item: DeckStackItem) => item.section === "main" && canAddCard(item.name),
    [canAddCard],
  );

  const artOverrides = usePreferencesStore((s) => s.artOverrides);
  const clearArtOverride = usePreferencesStore((s) => s.clearArtOverride);

  // The second section renders as a subsection appended to the Main Deck lane
  // below the Lands subsection, so it shows up naturally as you scroll the
  // visual stack. Titled "Maybeboard" for Forbidden-policy formats, else
  // "Sideboard" — consistent with the list view.
  // With drag-and-drop on, the second section always shows so it can take a drop.
  const sideboardGroups = useMemo<DeckStackGroup[]>(
    () =>
      sections.sideboard.length > 0 || onDropCard
        ? [
            {
              key: "sideboard",
              title: t(isMaybeboard ? "stack.maybeboardGroup" : "stack.sideboardGroup"),
              accent: groupAccent("sideboardGroup"),
              entries: sections.sideboard,
              dropTarget: { kind: "sideboard" },
            },
          ]
        : [],
    [sections.sideboard, isMaybeboard, onDropCard, t],
  );

  const [contextMenu, setContextMenu] = useState<{ item: DeckStackItem; x: number; y: number } | null>(null);
  const [pickerCard, setPickerCard] = useState<{ cardName: string; oracleId: string; target?: DeckCardTarget } | null>(null);

  useEffect(() => {
    if (!commanderTargets) return;
    if (!isCurrentDeckCardTarget(contextMenu?.item.commanderTarget, commanderTargets)) setContextMenu(null);
    if (!isCurrentDeckCardTarget(pickerCard?.target, commanderTargets)) setPickerCard(null);
  }, [commanderTargets, contextMenu, pickerCard]);

  const handleContextMenu = useCallback((item: DeckStackItem, x: number, y: number) => {
    setContextMenu({ item, x, y });
  }, []);

  const contextItem = contextMenu?.item;
  // Refreshes the open menu when the card-data request it joined succeeds.
  const contextOracleId = useCardOracleId(contextItem?.name ?? null);
  const contextHasAlternates = useHasAlternatePrintings(contextOracleId);
  const contextTarget = contextItem && contextItem.section !== "commander"
    ? { entry: contextItem, section: contextItem.section } satisfies DeckCardTarget
    : contextItem?.commanderTarget;
  const handleChooseArt = () => {
    if (!contextMenu) return;
    const oracleId = resolveOracleIdSync(contextMenu.item.name);
    if (oracleId) {
      setPickerCard({ cardName: contextMenu.item.name, oracleId, target: contextTarget });
    }
  };

  const handleClearOverride = useCallback(() => {
    if (!contextMenu) return;
    const oracleId = resolveOracleIdSync(contextMenu.item.name);
    if (oracleId) clearArtOverride(oracleId);
  }, [contextMenu, clearArtOverride]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/8 px-3 py-2">
        <div>
          <div className="text-[0.68rem] uppercase tracking-[0.22em] text-slate-500">{t("stack.deckView")}</div>
          <div className="mt-1 text-sm font-semibold text-white">{t("stack.visualDeckStack")}</div>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-300">
          <span className="rounded-full border border-white/10 bg-black/20 px-2 py-1">
            {t("stack.mainBadge", { count: mainDeckCount })}
          </span>
          {sideboardCount > 0 && (
            <span className="rounded-full border border-white/10 bg-black/20 px-2 py-1">
              {isMaybeboard
                ? t("stack.maybeboardBadge", { count: sideboardCount })
                : t("stack.sideboardBadge", { count: sideboardCount })}
            </span>
          )}
        </div>
      </div>

      <div className="thin-scrollbar flex-1 overflow-auto px-3 pt-4 pb-16">
        {!hasCards ? (
          <div className="flex h-full items-center justify-center rounded-[20px] border border-dashed border-white/10 bg-black/12 text-sm text-slate-500">
            {t("stack.emptyHint")}
          </div>
        ) : (
          <div className="flex min-h-full flex-col gap-4">
            {sections.commander.length > 0 && (
              <DeckStackSectionLane
                title={t("stack.commanderLane")}
                badge={t("stack.cardCount", { count: sections.commander.length })}
                entries={sections.commander}
                emptyLabel={t("stack.noCommander")}
                isMaybeboard={isMaybeboard}
                layout="grid"
                onOpenDetails={onOpenDetails}
                onAddCard={onAddCard}
                canAddCard={canAddStackCard}
                onRemoveCard={onRemoveCard}
                onMoveCard={onMoveCard}
                onRemoveCommander={onRemoveCommander}
                onCardHover={onCardHover}
                onContextMenu={handleContextMenu}
                onOpenCommanderPicker={onOpenCommanderPicker}
              />
            )}
            <DeckStackSectionLane
              title={t("stack.mainDeckLane")}
              badge={
                sideboardCount > 0
                  ? isMaybeboard
                    ? t("stack.mainMaybeBadge", { main: mainDeckCount, side: sideboardCount })
                    : t("stack.mainSideBadge", { main: mainDeckCount, side: sideboardCount })
                  : t("stack.cardCount", { count: mainDeckCount })
              }
              onSetAsCommander={onSetAsCommander}
              isCommanderEligible={isCommanderEligible}
              entries={sections.main}
              emptyLabel={t("stack.mainEmpty")}
              sectionOrder={sectionOrder}
              extraGroups={sideboardGroups}
              isMaybeboard={isMaybeboard}
              layout={layout}
              onOpenDetails={onOpenDetails}
              selectedKeys={selectedKeys}
              onToggleSelect={onToggleSelect}
              onDropCard={onDropCard}
              onDeleteCategory={onDeleteCategory}
              onAddCard={onAddCard}
              canAddCard={canAddStackCard}
              onRemoveCard={onRemoveCard}
              onMoveCard={onMoveCard}
              onRemoveCommander={onRemoveCommander}
              onCardHover={onCardHover}
              onContextMenu={handleContextMenu}
            />
          </div>
        )}
      </div>

      {contextMenu && (
        <DeckCardContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          cardName={contextMenu.item.name}
          hasOverride={!!artOverrides[contextOracleId ?? ""]}
          hasAlternates={contextHasAlternates}
          entry={contextTarget?.entry}
          oracleId={contextOracleId}
          onFinish={onChangePrinting && contextTarget && ((finish) => onChangePrinting(contextTarget, finish))}
          onChooseArt={handleChooseArt}
          onClearOverride={handleClearOverride}
          onClose={() => setContextMenu(null)}
        />
      )}

      {pickerCard && (
        <PrintingPickerModal
          cardName={pickerCard.cardName}
          oracleId={pickerCard.oracleId}
          entry={pickerCard.target?.entry}
          onApplyPrinting={onChangePrinting && pickerCard.target && ((finish, source) => {
            if (pickerCard.target) onChangePrinting(pickerCard.target, finish, source);
          })}
          onResetPrinting={onResetPrinting && pickerCard.target && (() => {
            if (pickerCard.target) onResetPrinting(pickerCard.target);
          })}
          onCardHover={onCardHover}
          onClose={() => setPickerCard(null)}
          returnFocusRef={pickerReturnFocusRef}
        />
      )}
    </div>
  );
}
