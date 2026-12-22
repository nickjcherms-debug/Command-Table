import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { GameFormat } from "../../adapter/types";
import { DECK_CONSTRUCTION_FORMATS } from "../../data/formatRegistry";
import { MenuSelect, type MenuSelectGroup } from "../ui/MenuSelect";
import { GenerateDeckDialog } from "./GenerateDeckDialog";
import { useDeckFolders } from "../../hooks/useDeckFolders";
import { ARCANA_SIGIL } from "../chrome/sectionEyebrow";

interface DeckBuilderToolbarProps {
  onBack: () => void;
  deckName: string;
  onDeckNameChange: (name: string) => void;
  /** Opens the saved deck in the Deck Lab; omitted while the deck is unsaved. */
  onOpenLab?: () => void;
  justSaved: boolean;
  onClearJustSaved: () => void;
  onSave: () => void;
  onClone: () => void;
  canClone: boolean;
  savedDecks: string[];
  onLoad: (name: string) => void;
  format: GameFormat;
  onFormatChange: (format: GameFormat) => void;
  /** Commander bracket chip shown beside the format (Commander-family formats only). */
  bracketSlot?: ReactNode;
  /** Export menu, rendered with the header's other actions. */
  exportSlot?: ReactNode;
  /** Starts a game against the AI with this deck; absent until the deck is saved. */
  onPlaytest?: () => void;
}

const CHIP = "inline-flex min-h-9 items-center rounded-full border px-3 font-display text-[11px] font-semibold uppercase tracking-[0.08em]";
const ACTION = "inline-flex min-h-11 shrink-0 items-center rounded-[10px] border bg-transparent px-4 font-display text-[11px] font-semibold uppercase tracking-[0.08em] disabled:opacity-40";
const GHOST = `${ACTION} border-ember/40 text-ember-text hover:bg-ember/10`;
const SAVED = `${ACTION} border-emerald-400/50 text-emerald-200`;

/**
 * The Spellbooks header: deck name in the grimoire face, the format and bracket
 * as chips, save state, and the deck's actions, ending in Playtest vs AI.
 */
export function DeckBuilderToolbar({
  onBack,
  deckName,
  onDeckNameChange,
  justSaved,
  onClearJustSaved,
  onSave,
  onClone,
  canClone,
  savedDecks,
  onLoad,
  format,
  onFormatChange,
  bracketSlot,
  exportSlot,
  onPlaytest,
  onOpenLab,
}: DeckBuilderToolbarProps) {
  const { t } = useTranslation(["deck-builder", "common", "menu"]);
  const [generating, setGenerating] = useState(false);
  const formatLabel =
    DECK_CONSTRUCTION_FORMATS.find((entry) => entry.format === format)?.label ?? format;
  const formatMenuItems = useMemo(
    () => DECK_CONSTRUCTION_FORMATS.map(({ format: value, label }) => ({ value, label })),
    [],
  );

  // Folder-aware deck switcher: group the saved decks the same way the library
  // does so jumping between decks while editing mirrors the library structure.
  const { group } = useDeckFolders();
  const grouped = useMemo(() => group(savedDecks), [group, savedDecks]);
  const isOrganized =
    grouped.starred.length > 0 || grouped.folders.some((entry) => entry.decks.length > 0);
  const deckGroups = useMemo<MenuSelectGroup[]>(() => {
    const toItems = (names: string[]) => names.map((name) => ({ value: name, label: name }));
    const result: MenuSelectGroup[] = [];
    if (grouped.starred.length > 0) {
      result.push({ label: t("switcher.starred"), items: toItems(grouped.starred) });
    }
    for (const { folder, decks } of grouped.folders) {
      if (decks.length > 0) result.push({ label: folder.name, items: toItems(decks) });
    }
    if (grouped.unfiled.length > 0) {
      result.push({ label: t("switcher.unfiled"), items: toItems(grouped.unfiled) });
    }
    return result;
  }, [grouped, t]);
  const flatDeckItems = useMemo(
    () => savedDecks.map((name) => ({ value: name, label: name })),
    [savedDecks],
  );

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-ember/25 bg-[#160f22] px-3 py-3 lg:px-7">
      <div className="flex min-w-0 flex-1 items-center gap-3 lg:flex-none">
        <button
          type="button"
          onClick={onBack}
          className="flex shrink-0 items-center gap-2.5 rounded-lg text-left"
          aria-label={`${t("toolbar.menu")}: ${t("menu:navThemed.decks")}`}
        >
          <img src={`/icons/sections/${ARCANA_SIGIL.decks}.png`} alt="" className="h-10 w-10" />
          <span className="hidden flex-col sm:flex">
            <span className="font-grimoire text-lg font-bold leading-tight text-ember-text">{t("menu:navThemed.decks")}</span>
            <span className="font-display text-[9.5px] uppercase tracking-[0.14em] text-fg-muted">{t("menu:nav.decks")}</span>
          </span>
        </button>
        <span aria-hidden="true" className="hidden text-fg-meta sm:inline">/</span>
        <label className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-display text-[9.5px] uppercase tracking-[0.14em] text-fg-muted">{t("toolbar.deckName")}</span>
          <input
            type="text"
            value={deckName}
            onChange={(e) => {
              onDeckNameChange(e.target.value);
              if (justSaved) onClearJustSaved();
            }}
            placeholder={t("toolbar.untitledDeck")}
            className="w-full min-w-0 truncate border-0 border-b border-ember/40 bg-transparent pb-0.5 font-grimoire text-2xl font-bold text-ember-text placeholder:text-fg-faint focus:border-ember focus:outline-none lg:w-64"
          />
        </label>
      </div>

      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <MenuSelect
          ariaLabel={t("toolbar.format")}
          label={formatLabel}
          selectedValue={format}
          items={formatMenuItems}
          onSelect={(value) => onFormatChange(value as GameFormat)}
          fitContainer
          wrapperClassName="min-w-0 flex-1 sm:w-48 sm:flex-none"
          className={`${CHIP} w-full justify-between gap-2 border-arcane/50 bg-transparent text-arcane-text hover:bg-arcane/10`}
        />
        {bracketSlot}
      </div>

      <div className="hidden flex-1 lg:block" />

      <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
        <button
          type="button"
          onClick={onSave}
          disabled={!deckName.trim()}
          className={justSaved ? SAVED : GHOST}
        >
          {justSaved ? t("toolbar.saved") : t("common:actions.save")}
        </button>
        <button type="button" onClick={onClone} disabled={!canClone} title={t("toolbar.cloneTitle")} className={GHOST}>
          {t("toolbar.clone")}
        </button>
        {exportSlot}
        {savedDecks.length > 0 && (
          <MenuSelect
            label={t("toolbar.loadDeck")}
            items={isOrganized ? undefined : flatDeckItems}
            groups={isOrganized ? deckGroups : undefined}
            selectedValue={deckName}
            filterable={savedDecks.length > 8}
            filterPlaceholder={t("switcher.searchPlaceholder")}
            noMatchesLabel={t("switcher.noMatches")}
            onSelect={onLoad}
            className={`${GHOST} gap-2`}
            wrapperClassName="min-w-0 shrink-0"
          />
        )}
        <button type="button" onClick={() => setGenerating(true)} className={`${GHOST} shrink-0`}>
          {t("generator.button")}
        </button>
        <GenerateDeckDialog open={generating} onClose={() => setGenerating(false)} onOpenDeck={onLoad} />
        {onOpenLab && (
          <button type="button" onClick={onOpenLab} className={`${GHOST} shrink-0`}>
            {t("lab.open")}
          </button>
        )}
        <button
          type="button"
          onClick={onPlaytest}
          disabled={!onPlaytest}
          title={onPlaytest ? undefined : t("toolbar.playtestNeedsSave")}
          className="inline-flex min-h-11 shrink-0 items-center rounded-[10px] bg-ember px-5 font-display text-xs font-bold uppercase tracking-[0.08em] text-[#1a1029] hover:bg-ember-bright disabled:opacity-45"
        >
          {t("toolbar.playtest")}
        </button>
      </div>
    </header>
  );
}
