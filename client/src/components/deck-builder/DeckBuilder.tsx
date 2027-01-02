import { type UIEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useIsMobile } from "../../hooks/useIsMobile";
import { DeckCardContextMenu } from "./DeckCardContextMenu";
import { PrintingPickerModal } from "./PrintingPickerModal";
import { CardSearch } from "./CardSearch";
import { CARD_SIZE, readCardSize, readSearchOpen, readSpellbookOpen, writeCardSize, writeSearchOpen, writeSpellbookOpen } from "./deckBuilderPrefs";
import type { CardSearchFilters } from "./CardSearch";
import { hasSearchCriteria } from "./searchFilters";
import { CardGrid } from "./CardGrid";
import { DeckStack } from "./DeckStack";
import { deckEntryKey, type DeckEntry, type FinishIntent } from "../../services/deckParser";
import {
  addCategory,
  cardMeta,
  deleteCategory,
  existingCategory,
  normalizeCategoryName,
  setPrimaryCategory,
  updateCardMeta,
  type DeckLabelColor,
  type DefaultPrintingPolicy,
} from "../../services/deckOrganizer";
import { formatMetadata } from "../../data/formatRegistry";
import { useAppNotificationStore } from "../../stores/appToastStore";
import { BulkEditBar } from "./BulkEditBar";
import { CardDetailsModal } from "./CardDetailsModal";
import { CardMetaBadges } from "./CardMetaBadges";
import { DeckBanner } from "./DeckBanner";
import { BracketEstimateChip, ManualBracketChip } from "./BracketEstimateChip";
import { ACTIVE_DECK_KEY } from "../../constants/storage";
import type { DeckDragPayload, DeckDropTarget } from "./deckDragData";
import { isMaybeboardPolicy, useSideboardPolicy } from "./useSideboardPolicy";
import { deckCardSelectionKey, useCardOracleId, useDeckEntryPrinting, useHasAlternatePrintings, type BoardGroupMode, type DeckCardTarget } from "./deckGrouping";
import { DeckList } from "./DeckList";
import { ExportDeckControl } from "./ExportDeckControl";
import { SupplementaryDeckEditor } from "./SupplementaryDeckEditor";
import { StatsPanel } from "./StatsPanel";
import type { GameFormat } from "../../adapter/types";
import { CommanderPanel } from "./CommanderPanel";
import { DeckBuilderToolbar } from "./DeckBuilderToolbar";
import { DeckSleeveControl } from "./DeckSleeveControl";
import { DeckBuilderTabBar } from "./DeckBuilderTabBar";
import { panelId, tabId } from "./deckBuilderTabs";
import { useDeckBuilder } from "./useDeckBuilder";
import type { SaveConflictResolution } from "./useDeckBuilder";
import type { CardHoverInfo } from "../card/CardPreview";

interface DeckBuilderProps {
  onCardHover?: (card: CardHoverInfo | null) => void;
  format: GameFormat;
  onFormatChange: (format: GameFormat) => void;
  initialDeckName?: string | null;
  backPath?: string;
  searchFilters: CardSearchFilters;
  onSearchFiltersChange: (filters: CardSearchFilters) => void;
  onResetSearch: () => void;
}

export function DeckBuilder({
  onCardHover,
  format,
  onFormatChange,
  initialDeckName = null,
  backPath = "/",
  searchFilters,
  onSearchFiltersChange,
  onResetSearch,
}: DeckBuilderProps) {
  const {
    sleeve,
    sleeveEditorIdentity,
    handleSleeveChange,
    deck,
    searchResults,
    deckName,
    bracket,
    comboDeclaration,
    handleComboDeclarationChange,
    savedDecks,
    justSaved,
    setJustSaved,
    commanders,
    commanderTargets,
    activeSurface,
    setActiveSurface,
    deckView,
    setDeckView,
    groupMode,
    setGroupMode,
    dirty,
    cardDataCache,
    compatibility,
    artOverrides,
    listContextMenu,
    setListContextMenu,
    listPickerCard,
    setListPickerCard,
    currentDeck,
    isCommander,
    deckSizeRule,
    estimate,
    auditEmptyReason,
    signals,
    signalsEmptyReason,
    cmcValues,
    colorDistribution,
    commanderColorIdentity,
    cardCounts,
    warnings,
    handleListContextMenu,
    handleListChooseArt,
    handleListClearOverride,
    handleOpenArtPicker,
    handleScrollToCard,
    handleSearchResults,
    handleSearchTrigger,
    handleAddCard,
    handleRemoveCard,
    handleAddSupplementary,
    handleRemoveSupplementary,
    handleIncrementCard,
    canIncrement,
    handleMoveCard,
    handleChangePrinting,
    handleResetPrinting,
    handleMoveAllCopies,
    organizer,
    updateOrganizer,
    applyPrintingPolicy,
    applyFinish,
    handleSetDefaultPrinting,
    handleImport,
    handleDeckNameChange,
    handleFormatChange,
    handleBracketChange,
    handleSave,
    handleClone,
    handleLoad,
    saveConflict,
    resolveSaveConflict,
    handleSetCommander,
    isCommanderEligible,
    commanderCandidateNames,
    handleRemoveCommander,
    signatureSpellCandidates,
    companionCandidateNames,
    handleSetSignatureSpell,
    handleRemoveSignatureSpell,
    handleSetCompanion,
    handleRemoveCompanion,
  } = useDeckBuilder({ format, onFormatChange, initialDeckName, searchFilters });
  const { t } = useTranslation(["deck-builder", "common"]);
  const showNotification = useAppNotificationStore((s) => s.showNotification);
  const isMaybeboard = isMaybeboardPolicy(useSideboardPolicy(format));

  const searchActive = hasSearchCriteria(searchFilters);
  // Wide screens: filters on the left, search results or the full deck in the
  // center, and the spellbook rail on the right. A new search brings the
  // results forward; "View deck" swaps back. Phones keep one surface at a time.
  const [centerView, setCenterView] = useState<"results" | "deck">(() => (searchActive ? "results" : "deck"));
  const handleFiltersChange = useCallback((filters: CardSearchFilters) => {
    onSearchFiltersChange(filters);
    if (hasSearchCriteria(filters)) setCenterView("results");
  }, [onSearchFiltersChange]);
  const handleResetSearch = useCallback(() => {
    onResetSearch();
    setCenterView("deck");
  }, [onResetSearch]);
  const deckCount = deck.main.reduce((sum, e) => sum + e.count, 0)
    + commanders.length
    + (deck.signature_spell?.length ?? 0);

  // Filters are an inline sidebar (≥820px) / overlay sheet (below 820px), shown on
  // demand so the deck canvas owns the space by default. The 820px breakpoint
  // matches the shell rail's appearance and the sheet's `min-[820px]:static`, so it
  // cleanly distinguishes "modal sheet" (narrow, rail hidden) from "inline sidebar"
  // (rail visible) — only the former gets dialog semantics + a focus trap.
  const isNarrow = useIsMobile(820);
  const filterPanelRef = useRef<HTMLDivElement>(null);
  const deckPanelRef = useRef<HTMLElement>(null);
  const listPickerReturnFocusRef = useRef<HTMLElement | SVGElement | null>(null);

  // List commander rows supply their source printing. Resolve an explicit
  // source to an image ID so a card-wide pin cannot override the preview.
  const [listHover, setListHover] = useState<CardHoverInfo | null>(null);
  const { scryfallId: listHoverPrintingId } = useDeckEntryPrinting({
    name: listHover?.name ?? "",
    count: 1,
    sourcePrinting: listHover?.sourcePrinting,
  });
  // Refreshes the open menu when the card-data request it joined succeeds.
  const listContextOracleId = useCardOracleId(listContextMenu?.cardName ?? null);
  const listContextHasAlternates = useHasAlternatePrintings(listContextOracleId);
  useEffect(() => {
    if (listHover) onCardHover?.({ ...listHover, scryfallId: listHoverPrintingId });
  }, [listHover, listHoverPrintingId, onCardHover]);

  function handleListHover(card: CardHoverInfo | null) {
    const source = card?.sourcePrinting;
    if (card && source && "selection" in source && source.selection === "explicit" && !card.scryfallId) {
      setListHover(card);
    } else {
      setListHover(null);
      onCardHover?.(card);
    }
  }

  const openListArtPicker = useCallback(
    (entry: DeckEntry, section: Exclude<DeckCardTarget["section"], "commander">, launcher: HTMLButtonElement) => {
      listPickerReturnFocusRef.current = launcher;
      launcher.focus();
      handleOpenArtPicker(entry.name, { entry, section });
    },
    [handleOpenArtPicker],
  );
  const openCommanderPicker = useCallback(
    (target: Extract<DeckCardTarget, { section: "commander" }>, launcher: HTMLButtonElement) => {
      listPickerReturnFocusRef.current = launcher;
      launcher.focus();
      handleOpenArtPicker(target.entry.name, target);
    },
    [handleOpenArtPicker],
  );
  const chooseListArtFromContextMenu = useCallback(() => {
    // The context-menu item unmounts as the picker opens, so its labelled deck
    // panel is the nearest durable return destination.
    listPickerReturnFocusRef.current = deckPanelRef.current;
    handleListChooseArt();
  }, [handleListChooseArt]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersAsDialog = filtersOpen && isNarrow;
  useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFiltersOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filtersOpen]);

  // Focus management for the filter sheet (mobile/tablet overlay only — the lg+
  // inline rail is part of the page flow and needs no trap). On open: move focus
  // into the sheet and trap Tab within it; on close: restore focus to whatever
  // opened it (the Search trigger).
  useEffect(() => {
    if (!filtersAsDialog) return;
    const panel = filterPanelRef.current;
    if (!panel) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusables = () =>
      panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
    focusables()[0]?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    panel.addEventListener("keydown", onKeyDown);
    return () => {
      panel.removeEventListener("keydown", onKeyDown);
      // Restore focus to the opener — but only if it's still visible. If the
      // sheet was closed programmatically (e.g. a surface switch that hid the
      // opener's section), focusing a display:none node silently drops focus to
      // <body>; getClientRects() is empty for hidden/disconnected nodes.
      if (previouslyFocused && previouslyFocused.getClientRects().length > 0) {
        previouslyFocused.focus();
      }
    };
  }, [filtersAsDialog]);
  // Dismiss the filter rail/sheet when switching surfaces (good UX: changing
  // tabs closes the overlay). The rail is a sibling of the main section — not a
  // descendant — so this is purely UX, not a visibility correctness guard.
  useEffect(() => {
    setFiltersOpen(false);
  }, [activeSurface]);

  // Unsaved-changes guard. beforeunload covers tab close / refresh / browser
  // back; an in-app confirm covers the back button and loading another deck.
  const navigate = useNavigate();
  type PendingAction = { type: "back" } | { type: "load"; name: string };
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const performAction = useCallback(
    (action: PendingAction) => {
      if (action.type === "back") navigate(backPath);
      else handleLoad(action.name);
    },
    [navigate, backPath, handleLoad],
  );

  const requestBack = useCallback(() => {
    if (dirty) setPendingAction({ type: "back" });
    else navigate(backPath);
  }, [dirty, navigate, backPath]);

  const requestLoad = useCallback(
    (name: string) => {
      if (dirty) setPendingAction({ type: "load", name });
      else handleLoad(name);
    },
    [dirty, handleLoad],
  );

  const pendingActionRef = useRef(pendingAction);
  pendingActionRef.current = pendingAction;
  // Invalidated on unmount so a save that finishes after the builder is gone
  // (e.g. browser back navigating away while it waits) cannot still act.
  useEffect(() => {
    return () => {
      pendingActionRef.current = null;
    };
  }, []);

  // Shared by Save & continue's own button, by a same-name conflict's "Save my version", and by
  // "Load saved version": only a positive outcome ("saved", or "loaded" once the conflict's load
  // actually replaced the editor) for the SAME pending request may still perform it — either can
  // change while the async work awaited.
  const continuePendingAfterSave = useCallback(
    (outcome: SaveConflictResolution | undefined, action: PendingAction) => {
      if ((outcome !== "saved" && outcome !== "loaded") || pendingActionRef.current !== action) return;
      setPendingAction(null);
      performAction(action);
    },
    [performAction],
  );

  const confirmSaveThen = useCallback(async () => {
    const action = pendingAction;
    if (!action) return;
    const outcome = await handleSave();
    continuePendingAfterSave(outcome, action);
  }, [pendingAction, handleSave, continuePendingAfterSave]);

  const confirmDiscardThen = useCallback(() => {
    const action = pendingAction;
    setPendingAction(null);
    if (action) performAction(action);
  }, [pendingAction, performAction]);

  // "Save my version" resolving a conflict raised mid-Save-&-continue must still perform the
  // pending request on success — otherwise the save lands but the unsaved-changes dialog comes
  // back over it, asking to save changes that are already saved.
  const confirmSaveConflictKeepMine = useCallback(() => {
    const action = pendingAction;
    void resolveSaveConflict("keepMine").then((outcome) => {
      if (action) continuePendingAfterSave(outcome, action);
    });
  }, [pendingAction, resolveSaveConflict, continuePendingAfterSave]);

  // "Load saved version" resolving a conflict raised mid-Save-&-continue is the user explicitly
  // discarding their edits (the unsaved dialog's own Discard choice), so it must still perform
  // the pending request once the load actually replaces the editor. Gated on resolveSaveConflict
  // returning "loaded" rather than firing unconditionally: a newer Load/edit racing the load
  // makes it bail.
  const confirmSaveConflictLoad = useCallback(() => {
    const action = pendingAction;
    void resolveSaveConflict("load").then((outcome) => {
      if (action) continuePendingAfterSave(outcome, action);
    });
  }, [pendingAction, resolveSaveConflict, continuePendingAfterSave]);

  // ── Archidekt-style organizer: details window, multi-select, drag-and-drop ──
  const [infoOpen, setInfoOpen] = useState(readSpellbookOpen);
  const [cardSize, setCardSize] = useState(() => readCardSize(isNarrow));
  const toggleInfo = useCallback(() => {
    setInfoOpen((open) => {
      writeSpellbookOpen(!open);
      return !open;
    });
  }, []);
  const [searchOpen, setSearchOpen] = useState(readSearchOpen);
  // While the cards are scrolled, the deck banner and supplementary row fold away
  // so the cards get the height; back at the top they return.
  const [deckScrolled, setDeckScrolled] = useState(false);
  const handleDeckScroll = useCallback((event: UIEvent<HTMLElement>) => {
    const scroller = event.target as HTMLElement;
    // Fold only with room to spare, or folding would end the scroll and bring the banner straight back.
    const room = scroller.scrollHeight - scroller.clientHeight;
    setDeckScrolled((folded) => (folded ? scroller.scrollTop > 8 : scroller.scrollTop > 48 && room > 240));
  }, []);
  const toggleSearch = useCallback(() => {
    setSearchOpen((open) => {
      writeSearchOpen(!open);
      return !open;
    });
  }, []);
  const [newCategory, setNewCategory] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  type DetailsRef =
    | { section: "main" | "sideboard"; key: string; name: string }
    | { section: "commander"; index: number };
  const [details, setDetails] = useState<DetailsRef | null>(null);

  // Re-read from the deck each render: a quantity or printing change replaces the row.
  const detailsTarget = useMemo((): DeckCardTarget | null => {
    if (!details) return null;
    if (details.section === "commander") return commanderTargets[details.index] ?? null;
    const rows = deck[details.section];
    const entry = rows.find((row) => deckEntryKey(row) === details.key)
      ?? rows.find((row) => row.name === details.name);
    return entry ? { entry, section: details.section } : null;
  }, [details, deck, commanderTargets]);
  useEffect(() => {
    if (details && !detailsTarget) setDetails(null);
  }, [details, detailsTarget]);
  const detailsOracleId = useCardOracleId(detailsTarget?.entry.name ?? null);

  const openDetails = useCallback((target: DeckCardTarget) => {
    setDetails(target.section === "commander"
      ? { section: "commander", index: target.index }
      : { section: target.section, key: deckEntryKey(target.entry), name: target.entry.name });
  }, []);

  const selectedTargets = useMemo(
    () => (["main", "sideboard"] as const).flatMap((section) =>
      deck[section]
        .filter((entry) => selectedKeys.has(deckCardSelectionKey(section, entry)))
        .map((entry): DeckCardTarget => ({ entry, section }))),
    [deck, selectedKeys],
  );
  const selectedNames = useMemo(
    () => [...new Set(selectedTargets.map((target) => target.entry.name))],
    [selectedTargets],
  );
  const toggleSelect = useCallback((target: { entry: DeckEntry; section: "main" | "sideboard" }) => {
    const key = deckCardSelectionKey(target.section, target.entry);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const stopSelecting = useCallback(() => {
    setSelecting(false);
    setSelectedKeys(new Set());
  }, []);
  useEffect(() => {
    if (deckView === "list") stopSelecting();
  }, [deckView, stopSelecting]);

  const reportPrintingResult = useCallback(({ changed, skipped }: { changed: number; skipped: number }) => {
    showNotification({
      title: t("organizer.printingAppliedTitle"),
      description: skipped > 0
        ? t("organizer.printingAppliedSkipped", { changed, skipped })
        : t("organizer.printingApplied", { count: changed }),
    });
  }, [showNotification, t]);

  const runBulk = useCallback(async (work: () => Promise<{ changed: number; skipped: number }>) => {
    setBulkBusy(true);
    try {
      reportPrintingResult(await work());
    } finally {
      setBulkBusy(false);
    }
  }, [reportPrintingResult]);

  const handleBulkCategory = useCallback((category: string, mode: "primary" | "add") => {
    updateOrganizer((prev) => {
      const name = existingCategory(prev, category) ?? category;
      return updateCardMeta(addCategory(prev, name), selectedNames, (meta) =>
        mode === "primary"
          ? setPrimaryCategory(meta, name)
          : meta.categories.some((own) => own.toLowerCase() === name.toLowerCase())
            ? meta
            : { ...meta, categories: [...meta.categories, name] });
    });
    setGroupMode("category");
  }, [selectedNames, setGroupMode, updateOrganizer]);

  const handleBulkLabel = useCallback((color: DeckLabelColor | undefined) => {
    updateOrganizer((prev) => updateCardMeta(prev, selectedNames, ({ label, ...meta }) =>
      color ? { ...meta, label: { color, text: label?.text ?? "" } } : meta));
  }, [selectedNames, updateOrganizer]);

  const handleSetDefault = useCallback((policy: DefaultPrintingPolicy | undefined) => {
    if (policy) void runBulk(() => handleSetDefaultPrinting(policy));
    else void handleSetDefaultPrinting(undefined);
  }, [handleSetDefaultPrinting, runBulk]);

  const handleAddDeckCategory = useCallback(() => {
    const name = normalizeCategoryName(newCategory);
    if (!name) return;
    updateOrganizer((prev) => addCategory(prev, name));
    setGroupMode("category");
    setNewCategory("");
  }, [newCategory, setGroupMode, updateOrganizer]);

  const handleDropCard = useCallback((target: DeckDropTarget, payload: DeckDragPayload) => {
    const category = target.kind === "section" ? target.section.category : undefined;
    const categorize = (name: string) => {
      if (category) updateOrganizer((prev) => updateCardMeta(prev, [name], (meta) => setPrimaryCategory(meta, category)));
    };
    if (payload.source === "search") {
      const card = searchResults.find((result) => result.name === payload.name);
      if (!card) return;
      handleAddCard(card, target.kind === "sideboard" ? "sideboard" : "main");
      categorize(card.name);
      return;
    }
    const entry = deck[payload.section].find((row) => deckEntryKey(row) === payload.key);
    if (!entry) return;
    const destination = target.kind === "sideboard" ? "sideboard" : "main";
    if (payload.section !== destination) handleMoveAllCopies(entry, payload.section);
    categorize(entry.name);
  }, [deck, handleAddCard, handleMoveAllCopies, searchResults, updateOrganizer]);

  const renderBadge = useCallback(
    (entry: DeckEntry) => <CardMetaBadges meta={organizer.cards[entry.name]} />,
    [organizer],
  );
  const commanderEntry = commanderTargets[0]?.entry;

  // Phone: tab bar picks one surface. md+: both columns show (the info rail can be hidden).
  const mainVisible = activeSurface === "deck" ? "flex" : "hidden md:flex";

  const handlePlaytest = useCallback(() => {
    try {
      localStorage.setItem(ACTIVE_DECK_KEY, deckName);
    } catch {
      // Storage unavailable: setup opens with its own deck choice.
    }
    navigate("/setup");
  }, [deckName, navigate]);
  const canPlaytest = !dirty && deckCount > 0 && savedDecks.includes(deckName);
  const showResultsCenter = !isNarrow && centerView === "results";
  // The spellbook column holds the deck list while results fill the center, so
  // it can only be folded away in deck view.
  const infoVisible = `${activeSurface === "info" ? "flex" : "hidden"} md:flex`;
  const spellbookOpen = infoOpen || showResultsCenter;

  const cardSearch = (
    <CardSearch
      onResults={handleSearchResults}
      onSearchTrigger={handleSearchTrigger}
      filters={searchFilters}
      onFiltersChange={handleFiltersChange}
      onReset={handleResetSearch}
    />
  );

  const deckListElement = (
    <DeckList
      deck={currentDeck}
      onRemoveCard={handleRemoveCard}
      onIncrementCard={handleIncrementCard}
      canIncrementCard={canIncrement}
      onMoveCard={handleMoveCard}
      onImport={handleImport}
      onCardHover={onCardHover && handleListHover}
      format={format}
      commanderInferenceFormat={isCommander ? format : undefined}
      compatibility={compatibility}
      cardDataCache={cardDataCache}
      groupMode={groupMode}
      organizer={organizer}
      onOpenDetails={(entry, section) => openDetails({ entry, section })}
      renderBadge={renderBadge}
      onChooseArt={(entry, section, x, y) => handleListContextMenu(entry.name, x, y, { entry, section })}
      onSetAsCommander={isCommander ? handleSetCommander : undefined}
      isCommanderEligible={isCommander ? isCommanderEligible : undefined}
      onOpenArtPicker={openListArtPicker}
      commanders={commanders}
      commanderTargets={commanderTargets}
      onCommanderMenu={(target, x, y) => handleListContextMenu(target.entry.name, x, y, target)}
      onOpenCommanderPicker={openCommanderPicker}
      onRemoveCommander={handleRemoveCommander}
    />
  );

  const filterPanel = filtersOpen ? (
    <div
      ref={filterPanelRef}
      role={filtersAsDialog ? "dialog" : undefined}
      aria-modal={filtersAsDialog ? true : undefined}
      aria-label={filtersAsDialog ? t("filters.title") : undefined}
      className={
        filtersAsDialog
          ? "fixed inset-y-0 left-0 z-[56] flex w-[min(20rem,85vw)] flex-col border-r border-white/10 bg-[#1b1229]/96 pt-[env(safe-area-inset-top)] backdrop-blur-md"
          : "flex w-64 flex-col border-r border-white/10 bg-black/12"
      }
    >
      <div className="flex shrink-0 items-center justify-between border-b border-white/8 px-4 py-3">
        <span className="text-sm font-semibold text-white">{t("filters.title")}</span>
        <button
          type="button"
          onClick={() => setFiltersOpen(false)}
          className="rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-white/10"
        >
          {t("filters.done")}
        </button>
      </div>
      <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto pb-16">
        {cardSearch}
      </div>
    </div>
  ) : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#120c1c]">
      <DeckBuilderToolbar
        onBack={requestBack}
        deckName={deckName}
        onDeckNameChange={handleDeckNameChange}
        justSaved={justSaved && !dirty}
        onClearJustSaved={() => setJustSaved(false)}
        onSave={handleSave}
        onClone={handleClone}
        canClone={deckCount > 0}
        savedDecks={savedDecks}
        onLoad={requestLoad}
        format={format}
        onFormatChange={handleFormatChange}
        bracketSlot={isCommander
          ? (bracket !== null ? <ManualBracketChip bracket={bracket} /> : <BracketEstimateChip tier={estimate?.tier ?? null} />)
          : undefined}
        exportSlot={
          <ExportDeckControl
            deck={currentDeck}
            triggerClassName={() => "inline-flex min-h-11 shrink-0 items-center rounded-[10px] border border-ember/40 bg-transparent px-4 font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-ember-text hover:bg-ember/10 disabled:opacity-40"}
          />
        }
        onPlaytest={canPlaytest ? handlePlaytest : undefined}
        onOpenLab={canPlaytest ? () => navigate(`/deck-lab?deck=${encodeURIComponent(deckName)}`) : undefined}
      />

      <DeckBuilderTabBar
        activeSurface={activeSurface}
        onSurfaceChange={setActiveSurface}
        deckCount={deckCount}
      />

      <div className="flex min-h-0 flex-1 flex-col">
        {/* Mobile filter sheet: portaled to `document.body` so it paints above
            AppShell ChromeControls (z-40) and TabBar (z-50), which live outside
            the shell content column's `relative z-10` stacking context. */}
        {filtersAsDialog &&
          createPortal(
            <>
              <button
                type="button"
                aria-label={t("filters.close")}
                onClick={() => setFiltersOpen(false)}
                className="fixed inset-0 z-[55] bg-black/60"
              />
              {filterPanel}
            </>,
            document.body,
          )}
        {/* Wide screens: the search filters drop down from a bar across the
            top, so the cards below get the full width. */}
        {!isNarrow && (
          <div role="search" aria-label={t("spellbook.searchTitle")} className="shrink-0 border-b border-ember/18 bg-[#160f22]">
            <h2 className="m-0">
              <button
                type="button"
                aria-expanded={searchOpen}
                aria-controls="deck-search-filters"
                onClick={toggleSearch}
                className="flex min-h-11 w-full items-center gap-3 px-5 py-2 text-left hover:bg-ember/5"
              >
                <span className="font-grimoire text-xl font-bold text-ember-text">{t("spellbook.searchTitle")}</span>
                {searchActive && !searchOpen && (
                  <span className="text-sm text-fg-muted">{t("search.results", { count: searchResults.length })}</span>
                )}
                <span aria-hidden className={`ml-auto text-ember-text transition-transform ${searchOpen ? "rotate-180" : ""}`}>▾</span>
              </button>
            </h2>
            {/* Hidden rather than unmounted, so a running search and typed set codes survive closing it. */}
            <div id="deck-search-filters" hidden={!searchOpen} className="thin-scrollbar max-h-[40vh] overflow-y-auto border-t border-ember/12">
              <CardSearch
                layout="bar"
                onResults={handleSearchResults}
                onSearchTrigger={handleSearchTrigger}
                filters={searchFilters}
                onFiltersChange={handleFiltersChange}
                onReset={handleResetSearch}
              />
            </div>
          </div>
        )}

        {/* Wide screens: the cards, with the spellbook in a column on their right. */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Center: search results or the full deck canvas. Tab panel for the
            phone tab bar; on md+ it's simply a visible column (the
            controlling tab is display:none, but aria-labelledby still resolves
            its name from the hidden node, so the region stays labelled). */}
        <section
          ref={deckPanelRef}
          id={panelId("deck")}
          role="tabpanel"
          aria-labelledby={tabId("deck")}
          tabIndex={-1}
          className={`${mainVisible} min-h-0 min-w-0 flex-1 flex-col overflow-hidden`}
        >
          {!isNarrow && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-ember/15 px-4 py-3 lg:px-6">
              <h2 className="font-grimoire text-2xl font-bold text-ember-text">
                {showResultsCenter ? t("search.results", { count: searchResults.length }) : t("spellbook.yourDeck")}
              </h2>
              <div role="group" aria-label={t("spellbook.centerView")} className="flex gap-1.5">
                {(["results", "deck"] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    aria-pressed={centerView === view}
                    onClick={() => setCenterView(view)}
                    className={`min-h-10 rounded-full px-4 font-display text-[11px] font-semibold uppercase tracking-[0.08em] ${
                      centerView === view ? "bg-ember text-[#1a1029]" : "border border-ember/40 text-ember-text hover:bg-ember/10"
                    }`}
                  >
                    {view === "results" ? t("spellbook.showResults") : t("spellbook.viewDeck", { count: deckCount })}
                  </button>
                ))}
              </div>
            </div>
          )}
          {showResultsCenter ? (
            <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-16 lg:px-6">
              {searchActive ? (
                <CardGrid
                  cards={searchResults}
                  onAddCard={handleAddCard}
                  onCardHover={onCardHover}
                  cardCounts={cardCounts}
                  legalityFormat={searchFilters.browseFormat}
                  minTileWidth={cardSize}
                />
              ) : (
                <p className="mx-auto mt-16 max-w-sm text-center font-grimoire text-xl italic text-fg-muted">{t("spellbook.emptyResults")}</p>
              )}
            </div>
          ) : (
          <>
          {!deckScrolled && <DeckBanner
            deckName={deckName}
            formatLabel={formatMetadata(format)?.label ?? format}
            commander={commanderEntry}
            cardCount={deckCount}
            deckSizeRule={deckSizeRule}
            isCommander={isCommander}
            estimate={estimate}
            manualBracket={bracket}
            cmcValues={cmcValues}
            colorDistribution={colorDistribution}
            defaultPrinting={organizer.defaultPrinting}
            onSetDefaultPrinting={handleSetDefault}
          />}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/8 px-3 py-2">
            <div className="flex items-center gap-2">
              {isNarrow && (
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                aria-pressed={filtersOpen}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm transition-colors ${
                  filtersOpen || searchActive
                    ? "border-white/18 bg-white/10 text-white"
                    : "border-white/10 bg-black/18 text-slate-200 hover:bg-white/6"
                }`}
              >
                <FunnelIcon />
                {t("filters.search")}
              </button>
              )}
              <DeckSleeveControl
                key={sleeveEditorIdentity}
                value={sleeve?.choice === "profileDefault" ? null : sleeve?.choice ?? null}
                onChange={handleSleeveChange}
              />
            </div>

            {searchActive && isNarrow ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">{t("search.results", { count: searchResults.length })}</span>
                <button
                  type="button"
                  onClick={onResetSearch}
                  className="rounded-xl border border-white/10 bg-black/18 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/6"
                >
                  &larr; {t("deck.backToDeck")}
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1 rounded-lg border border-white/8 bg-black/18 p-0.5" role="group" aria-label={t("organizer.groupBy")}>
                  {(["category", "type", "color"] as const satisfies readonly BoardGroupMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setGroupMode(mode)}
                      aria-pressed={groupMode === mode}
                      aria-label={mode === "category" ? t("organizer.groupByCategory") : mode === "type" ? t("deck.groupByType") : t("deck.groupByColor")}
                      className={`rounded-md px-2 py-1 text-xs transition-colors ${
                        groupMode === mode
                          ? "bg-ember font-semibold text-abyss"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {mode === "category" ? t("organizer.groupCategory") : mode === "type" ? t("deck.groupType") : t("deck.groupColor")}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1 rounded-lg border border-white/8 bg-black/18 p-0.5" role="group" aria-label={t("organizer.view")}>
                  {(["stack", "grid", "list"] as const).map((view) => {
                    const label = view === "list" ? t("deck.listView") : view === "stack" ? t("deck.stackView") : t("organizer.gridView");
                    return (
                      <button
                        key={view}
                        type="button"
                        onClick={() => setDeckView(view)}
                        aria-label={label}
                        aria-pressed={deckView === view}
                        title={label}
                        className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                          deckView === view
                            ? "bg-ember text-abyss"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {view === "list" ? <ListViewIcon /> : view === "stack" ? <ColumnsViewIcon /> : <StackViewIcon />}
                      </button>
                    );
                  })}
                </div>
                {deckView !== "list" && (
                  <label className="flex items-center gap-2 text-xs text-slate-400">
                    {t("organizer.cardSize")}
                    <input
                      type="range"
                      min={CARD_SIZE.min}
                      max={CARD_SIZE.max}
                      step={CARD_SIZE.step}
                      value={cardSize}
                      onChange={(event) => {
                        const size = Number(event.target.value);
                        setCardSize(size);
                        writeCardSize(size);
                      }}
                      className="h-7 w-24 accent-ember"
                    />
                  </label>
                )}
                {deckView !== "list" && (
                  <button
                    type="button"
                    onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
                    aria-pressed={selecting}
                    className={`rounded-xl border px-2.5 py-1 text-xs transition-colors ${
                      selecting
                        ? "border-sky-400/50 bg-sky-500/20 text-sky-100"
                        : "border-white/8 bg-black/18 text-slate-200 hover:bg-white/6"
                    }`}
                  >
                    {selecting ? t("organizer.doneSelecting") : t("organizer.select")}
                  </button>
                )}
                <form
                  className="flex items-center gap-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleAddDeckCategory();
                  }}
                >
                  <label htmlFor="deck-new-category" className="sr-only">{t("organizer.newCategory")}</label>
                  <input
                    id="deck-new-category"
                    value={newCategory}
                    onChange={(event) => setNewCategory(event.target.value)}
                    placeholder={t("organizer.newCategory")}
                    className="h-7 w-32 rounded-lg border border-white/10 bg-black/18 px-2 text-xs text-white placeholder-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={!normalizeCategoryName(newCategory)}
                    className="h-7 rounded-lg border border-white/10 bg-black/18 px-2 text-xs text-slate-200 hover:bg-white/6 disabled:opacity-40"
                  >
                    {t("organizer.addCategory")}
                  </button>
                </form>
              </div>
            )}
          </div>

          {selecting && !(searchActive && isNarrow) && (
            <BulkEditBar
              count={selectedTargets.length}
              categories={organizer.categories}
              busy={bulkBusy}
              onSetCategory={handleBulkCategory}
              onClearCategories={() => updateOrganizer((prev) => updateCardMeta(prev, selectedNames, (meta) => ({ ...meta, categories: [] })))}
              onSetLabel={handleBulkLabel}
              onSetOwned={(owned) => updateOrganizer((prev) => updateCardMeta(prev, selectedNames, (meta) => ({ ...meta, owned })))}
              onSetFinish={(finish: FinishIntent | undefined) => void runBulk(() => applyFinish(selectedTargets, finish))}
              onApplyPrinting={(policy) => void runBulk(() => applyPrintingPolicy(selectedTargets, policy))}
              onSelectAll={() => setSelectedKeys(new Set((["main", "sideboard"] as const).flatMap((section) =>
                deck[section].map((entry) => deckCardSelectionKey(section, entry)))))}
              onClear={() => setSelectedKeys(new Set())}
            />
          )}

          <div data-deck-scroll className="min-h-0 flex-1 overflow-hidden" onScrollCapture={handleDeckScroll}>
            {searchActive && isNarrow ? (
              <div className="thin-scrollbar h-full overflow-y-auto pb-16">
                <CardGrid
                  cards={searchResults}
                  onAddCard={handleAddCard}
                  onCardHover={onCardHover}
                  cardCounts={cardCounts}
                  legalityFormat={searchFilters.browseFormat}
                />
              </div>
            ) : (
              <div className="flex h-full min-h-0">
                {/* Wide screens: results sit beside the deck, so a result can be
                    dragged straight onto a category column. */}
                {searchActive && (
                  <aside
                    aria-label={t("organizer.searchResults")}
                    className="flex w-64 shrink-0 flex-col border-r border-white/8 bg-black/10 xl:w-80"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-white/8 px-3 py-2">
                      <span className="text-xs text-slate-400">{t("search.results", { count: searchResults.length })}</span>
                      <button
                        type="button"
                        onClick={onResetSearch}
                        className="rounded-lg border border-white/10 bg-black/18 px-2 py-1 text-xs text-slate-200 hover:bg-white/6"
                      >
                        {t("organizer.closeResults")}
                      </button>
                    </div>
                    <p className="px-3 pt-2 text-[11px] text-slate-500">{t("organizer.dragHint")}</p>
                    <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto pb-16">
                      <CardGrid
                        cards={searchResults}
                        onAddCard={handleAddCard}
                        onCardHover={onCardHover}
                        cardCounts={cardCounts}
                        legalityFormat={searchFilters.browseFormat}
                        draggableCards
                      />
                    </div>
                  </aside>
                )}
                {/* Validation warnings pin as a banner above the deck so they stay
                    visible in every view; capped so many violations can't swallow
                    the canvas. */}
                <div className="flex min-w-0 flex-1 flex-col">
                  {warnings.length > 0 && (
                    <div className="thin-scrollbar max-h-32 shrink-0 space-y-0.5 overflow-y-auto border-b border-white/8 px-3 py-2">
                      {warnings.map((w) => (
                        <div
                          key={w}
                          className="rounded-xl border border-amber-300/18 bg-amber-400/8 px-2 py-1 text-xs text-amber-200"
                        >
                          {w}
                        </div>
                      ))}
                    </div>
                  )}
                  {!deckScrolled && <SupplementaryDeckEditor
                    deck={deck}
                    onAdd={handleAddSupplementary}
                    onRemove={handleRemoveSupplementary}
                  />}
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {deckView === "list" ? (
                      <div className="thin-scrollbar h-full overflow-y-auto px-3 pt-3 pb-16">
                        {deckListElement}
                      </div>
                    ) : (
                      <DeckStack
                        deck={deck}
                        commanders={commanders}
                        commanderTargets={commanderTargets}
                        onOpenCommanderPicker={openCommanderPicker}
                        cardDataCache={cardDataCache}
                        groupMode={groupMode}
                        organizer={organizer}
                        layout={deckView === "grid" ? "grid" : "stack"}
                        cardWidth={cardSize}
                        onOpenDetails={openDetails}
                        selectedKeys={selecting ? selectedKeys : undefined}
                        onToggleSelect={toggleSelect}
                        onDropCard={handleDropCard}
                        onDeleteCategory={(category) => updateOrganizer((prev) => deleteCategory(prev, category))}
                        onAddCard={(entry) => handleIncrementCard(entry, "main")}
                        canAddCard={canIncrement}
                        onRemoveCard={handleRemoveCard}
                        onMoveCard={handleMoveCard}
                        onRemoveCommander={handleRemoveCommander}
                        onCardHover={onCardHover}
                        format={format}
                        onChangePrinting={handleChangePrinting}
                        onResetPrinting={handleResetPrinting}
                        onSetAsCommander={isCommander ? handleSetCommander : undefined}
                        isCommanderEligible={isCommander ? isCommanderEligible : undefined}
                        pickerReturnFocusRef={deckPanelRef}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
          </>
          )}
        </section>

        {/* The spellbook rail: commander, the deck list while results fill the
            center, then curve, colors, legality, coverage and bracket. */}
        <section
          id={panelId("info")}
          role="tabpanel"
          aria-labelledby={tabId("info")}
          className={`${infoVisible} min-h-0 w-full flex-1 flex-col overflow-hidden border-ember/18 bg-[#160f22] md:flex-none md:border-l ${
            spellbookOpen ? "md:w-80 2xl:w-96" : "md:w-12"
          }`}
        >
          {!isNarrow && (
            <h2 className="m-0 shrink-0">
              {showResultsCenter ? (
                <span className="flex min-h-11 items-center px-5 py-2 font-grimoire text-xl font-bold text-ember-text">{t("spellbook.yourSpellbook")}</span>
              ) : (
                <button
                  type="button"
                  aria-expanded={infoOpen}
                  aria-controls="deck-spellbook-strip"
                  onClick={toggleInfo}
                  className={`flex w-full items-center gap-3 text-left hover:bg-ember/5 ${
                    infoOpen ? "min-h-11 px-5 py-2" : "flex-col py-4"
                  }`}
                >
                  <span className={`font-grimoire text-xl font-bold text-ember-text ${infoOpen ? "" : "order-2 [writing-mode:vertical-rl]"}`}>{t("spellbook.yourSpellbook")}</span>
                  <span aria-hidden className={`text-ember-text ${infoOpen ? "ml-auto -rotate-90" : "rotate-90"}`}>▾</span>
                </button>
              )}
            </h2>
          )}
          {/* Phones give the spellbook its own tab; wider screens keep it beside the cards. */}
          <div id="deck-spellbook-strip" className={`thin-scrollbar ${spellbookOpen ? "" : "md:hidden"} flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-5 pb-16 md:pt-1`}>
            {isCommander && (
              <CommanderPanel
                commanders={commanders}
                deck={deck.main}
                deckComposition="commanders-outside"
                cardDataCache={cardDataCache}
                deckSizeRule={deckSizeRule}
                commanderCandidates={commanderCandidateNames}
                onSetCommander={handleSetCommander}
                onRemoveCommander={handleRemoveCommander}
                signatureSpell={deck.signature_spell?.[0]}
                signatureSpellCandidates={signatureSpellCandidates}
                onSetSignatureSpell={handleSetSignatureSpell}
                onRemoveSignatureSpell={handleRemoveSignatureSpell}
                companion={deck.companion}
                companionCandidates={companionCandidateNames}
                onSetCompanion={handleSetCompanion}
                onRemoveCompanion={handleRemoveCompanion}
                onCardHover={onCardHover}
                formatValidationReasons={compatibility?.selected_format_reasons}
                commanderColorIdentity={commanderColorIdentity}
              />
            )}
            {showResultsCenter && deckListElement}
            <StatsPanel
              compatibility={compatibility}
              cmcValues={cmcValues}
              colorDistribution={colorDistribution}
              isCommander={isCommander}
              estimate={estimate}
              manualBracket={bracket}
              onBracketChange={handleBracketChange}
              comboDeclaration={comboDeclaration}
              onComboDeclarationChange={handleComboDeclarationChange}
              auditEmptyReason={auditEmptyReason}
              signals={signals}
              signalsEmptyReason={signalsEmptyReason}
              onCardClick={handleScrollToCard}
            />
          </div>
        </section>
        </div>
      </div>

      {detailsTarget && !listPickerCard && (() => {
        const target = detailsTarget;
        const { entry } = target;
        const oracleId = detailsOracleId;
        return (
          <CardDetailsModal
            target={target}
            card={cardDataCache.get(entry.name)}
            meta={cardMeta(organizer, entry.name)}
            categories={organizer.categories}
            isMaybeboard={isMaybeboard}
            canIncrement={target.section === "main" ? canIncrement(entry.name) : true}
            onIncrement={() => { if (target.section !== "commander") handleIncrementCard(entry, target.section); }}
            onDecrement={() => { if (target.section !== "commander") handleRemoveCard(entry, target.section); }}
            onMoveAll={target.section === "commander" ? undefined : () => handleMoveAllCopies(entry, target.section as "main" | "sideboard")}
            onUpdateMeta={(update) => updateOrganizer((prev) => updateCardMeta(prev, [entry.name], update))}
            onChangePrinting={oracleId ? () => setListPickerCard({ cardName: entry.name, oracleId, target }) : undefined}
            onClose={() => setDetails(null)}
            returnFocusRef={deckPanelRef}
          />
        );
      })()}

      {listContextMenu && (
        <DeckCardContextMenu
          x={listContextMenu.x}
          y={listContextMenu.y}
          cardName={listContextMenu.cardName}
          hasOverride={!!artOverrides[listContextOracleId ?? ""]}
          hasAlternates={listContextHasAlternates}
          entry={listContextMenu.target?.entry}
          oracleId={listContextOracleId}
          onFinish={listContextMenu.target && ((finish) => {
            if (listContextMenu.target) handleChangePrinting(listContextMenu.target, finish);
          })}
          onChooseArt={chooseListArtFromContextMenu}
          onClearOverride={handleListClearOverride}
          onClose={() => setListContextMenu(null)}
        />
      )}

      {listPickerCard && (
        <PrintingPickerModal
          cardName={listPickerCard.cardName}
          oracleId={listPickerCard.oracleId}
          entry={listPickerCard.target?.entry}
          onApplyPrinting={listPickerCard.target && ((finish, source) => {
            if (listPickerCard.target) handleChangePrinting(listPickerCard.target, finish, source);
          })}
          onResetPrinting={listPickerCard.target && (() => {
            if (listPickerCard.target) handleResetPrinting(listPickerCard.target);
          })}
          onCardHover={onCardHover}
          onClose={() => setListPickerCard(null)}
          returnFocusRef={listPickerReturnFocusRef}
        />
      )}

      {saveConflict ? (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("saveConflict.title")}
        >
          <button
            type="button"
            aria-label={t("unsaved.dismiss")}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => void resolveSaveConflict("dismiss")}
          />
          <div className="relative z-10 w-full max-w-sm rounded-[22px] border border-white/10 bg-[#1b1229]/96 p-5 shadow-[0_28px_80px_rgba(0,0,0,0.42)] backdrop-blur-md">
            <h2 className="text-base font-semibold text-white">{t("saveConflict.title")}</h2>
            <p className="mt-1.5 text-sm text-slate-400">
              {saveConflict.snapshot.raw === null
                ? t("saveConflict.bodyDeleted", { name: saveConflict.snapshot.name })
                : t("saveConflict.bodyChanged", { name: saveConflict.snapshot.name })}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void resolveSaveConflict("dismiss")}
                className="rounded-xl border border-white/10 bg-black/18 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/6"
              >
                {t("common:actions.cancel")}
              </button>
              {saveConflict.snapshot.raw !== null && (
                <button
                  type="button"
                  onClick={confirmSaveConflictLoad}
                  className="rounded-xl border border-white/10 bg-black/18 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/6"
                >
                  {t("saveConflict.loadSaved")}
                </button>
              )}
              <button
                type="button"
                onClick={confirmSaveConflictKeepMine}
                className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-1.5 text-sm text-red-200 hover:bg-red-500/20"
              >
                {t("saveConflict.saveMine")}
              </button>
            </div>
          </div>
        </div>
      ) : (
        pendingAction && (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t("unsaved.title")}
          >
            <button
              type="button"
              aria-label={t("unsaved.dismiss")}
              className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
              onClick={() => setPendingAction(null)}
            />
            <div className="relative z-10 w-full max-w-sm rounded-[22px] border border-white/10 bg-[#1b1229]/96 p-5 shadow-[0_28px_80px_rgba(0,0,0,0.42)] backdrop-blur-md">
              <h2 className="text-base font-semibold text-white">{t("unsaved.title")}</h2>
              <p className="mt-1.5 text-sm text-slate-400">
                {pendingAction.type === "back"
                  ? t("unsaved.bodyLeaving")
                  : t("unsaved.bodyLoading")}
              </p>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingAction(null)}
                  className="rounded-xl border border-white/10 bg-black/18 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/6"
                >
                  {t("common:actions.cancel")}
                </button>
                <button
                  type="button"
                  onClick={confirmDiscardThen}
                  className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-1.5 text-sm text-red-200 hover:bg-red-500/20"
                >
                  {t("unsaved.discard")}
                </button>
                <button
                  type="button"
                  onClick={confirmSaveThen}
                  disabled={!deckName.trim()}
                  title={deckName.trim() ? undefined : t("toolbar.nameToSave")}
                  className="rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 text-sm text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-40"
                >
                  {t("unsaved.saveAndContinue")}
                </button>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}

function FunnelIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M2 3.5A.5.5 0 0 1 2.5 3h11a.5.5 0 0 1 .39.812L9.5 9.3v3.2a.5.5 0 0 1-.276.447l-2 1A.5.5 0 0 1 6.5 13.5V9.3L2.11 3.812A.5.5 0 0 1 2 3.5Z" />
    </svg>
  );
}

function ListViewIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
      <line x1="3" y1="4" x2="13" y2="4" />
      <line x1="3" y1="8" x2="13" y2="8" />
      <line x1="3" y1="12" x2="13" y2="12" />
    </svg>
  );
}

function ColumnsViewIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" className="h-4 w-4" aria-hidden="true">
      <rect x="1.5" y="2" width="3.5" height="12" rx="1" />
      <rect x="6.25" y="2" width="3.5" height="9" rx="1" />
      <rect x="11" y="2" width="3.5" height="11" rx="1" />
    </svg>
  );
}

function StackViewIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" className="h-4 w-4" aria-hidden="true">
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </svg>
  );
}
