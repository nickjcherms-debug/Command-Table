import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { GameFormat, MatchType } from "../../adapter/types";
import {
  DECKS_CHANGED_EVENT,
  getDeckMeta,
  listSavedDeckNames,
  loadSavedDeck,
  type DeckMeta,
} from "../../constants/storage";
import { formatMetadata } from "../../data/formatRegistry";
import { useDeckFolders } from "../../hooks/useDeckFolders";
import { evaluateDeckCompatibilityBatch } from "../../services/deckCompatibility";
import { StarIcon } from "../menu/DeckActionsMenu";
import { getDeckCardCount } from "../menu/deckHelpers";

/** How many decks the quick list shows before "Browse all". */
const QUICK_LIMIT = 6;

interface QuickDeck {
  name: string;
  meta: DeckMeta | null;
}

/** Starred decks first, then the most recently played or added. */
function rankDecks(names: readonly string[]): QuickDeck[] {
  const recency = (meta: DeckMeta | null) => Math.max(meta?.lastPlayedAt ?? 0, meta?.addedAt ?? 0);
  return names
    .map((name) => ({ name, meta: getDeckMeta(name) }))
    .sort((a, b) => {
      const starred = Number(!!b.meta?.starred) - Number(!!a.meta?.starred);
      return starred !== 0 ? starred : recency(b.meta) - recency(a.meta);
    });
}

interface QuickDeckListProps {
  activeDeckName: string | null;
  onSelect: (name: string) => void;
  /** Total saved decks, for the "Browse all" label. */
  onBrowseAll: () => void;
  browseOpen: boolean;
  selectedFormat: GameFormat | null;
  selectedMatchType: MatchType;
}

interface Verdicts {
  key: string;
  /** Decks the engine ruled out for the selected format. */
  illegal: ReadonlySet<string>;
}

/**
 * Proving Grounds' compact deck chooser: favorites and recent decks with their
 * win records, one click to pick. The full library stays one click away.
 */
export function QuickDeckList({ activeDeckName, onSelect, onBrowseAll, browseOpen, selectedFormat, selectedMatchType }: QuickDeckListProps) {
  const { t } = useTranslation(["game", "menu"]);
  const { toggleStar } = useDeckFolders();
  const [names, setNames] = useState<string[]>(listSavedDeckNames);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const refresh = () => {
      setNames(listSavedDeckNames());
      setRevision((r) => r + 1);
    };
    window.addEventListener(DECKS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(DECKS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  // `revision` re-ranks after a star or a recorded result changes metadata.
  const ranked = useMemo(() => rankDecks(names), [names, revision]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only decks the engine calls legal in the chosen format belong here. Check in
  // rank order until the list is full, then swap it in once so rows do not shuffle.
  const key = `${selectedFormat ?? ""}\0${selectedMatchType}\0${revision}`;
  const [verdicts, setVerdicts] = useState<Verdicts | null>(null);
  useEffect(() => {
    if (!selectedFormat) return;
    let cancelled = false;
    void (async () => {
      const illegal = new Set<string>();
      let legal = 0;
      try {
        for (const { name } of ranked) {
          const deck = loadSavedDeck(name);
          if (!deck) continue;
          const results = await evaluateDeckCompatibilityBatch([{ name, deck }], {
            selectedFormat,
            selectedMatchType,
            summaryOnly: true,
          });
          if (cancelled) return;
          if (results[name]?.selected_format_compatible === false) illegal.add(name);
          else if (++legal >= QUICK_LIMIT) break;
        }
      } catch {
        // Card data unavailable: list what is known. Start still checks the chosen deck.
      }
      if (!cancelled) setVerdicts({ key, illegal });
    })();
    return () => {
      cancelled = true;
    };
  }, [key, ranked, selectedFormat, selectedMatchType]);

  const checking = selectedFormat != null && verdicts?.key !== key;
  const decks = useMemo(
    () => ranked
      .filter(({ name }) => !verdicts?.illegal.has(name))
      .slice(0, QUICK_LIMIT)
      .map((deck) => ({ ...deck, cards: getDeckCardCount(deck.name) })),
    [ranked, verdicts],
  );
  const format = selectedFormat ? (formatMetadata(selectedFormat)?.label ?? selectedFormat) : "";

  return (
    <div className="flex flex-col gap-2">
      {names.length === 0 ? (
        <p className="text-sm text-slate-400">{t("gameSetup.quick.noDecks")}</p>
      ) : checking ? (
        <p role="status" className="text-sm text-slate-400">{t("gameSetup.quick.checkingLegality", { format })}</p>
      ) : decks.length === 0 ? (
        <p className="text-sm text-slate-400">{t("gameSetup.quick.noLegalDecks", { format })}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {decks.map(({ name, meta, cards }) => {
            const active = name === activeDeckName;
            const record = meta?.record;
            const recordLabel = record && record.wins + record.losses + record.draws > 0
              ? record.draws > 0
                ? t("menu:deckTile.recordWithDraws", { wins: record.wins, losses: record.losses, draws: record.draws })
                : t("menu:deckTile.record", { wins: record.wins, losses: record.losses })
              : null;
            return (
              <li key={name} className="flex items-stretch gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelect(name)}
                  aria-pressed={active}
                  className={`flex min-h-[52px] min-w-0 flex-1 items-center gap-3 rounded-[10px] border px-3 text-left transition-colors ${
                    active
                      ? "border-ember bg-[#2a1a3a]"
                      : "border-transparent bg-white/[0.04] hover:border-ember/40 hover:bg-white/[0.07]"
                  }`}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-display text-[0.95rem] font-semibold text-ember-text">{name}</span>
                    <span className="text-xs text-slate-400">{t("gameSetup.deckPreview.cardCount", { count: cards })}</span>
                  </span>
                  {recordLabel && (
                    <span className="shrink-0 rounded bg-ember/15 px-1.5 py-0.5 font-display text-[10px] font-semibold tabular-nums text-ember-soft">
                      {recordLabel}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleStar(name)}
                  aria-pressed={!!meta?.starred}
                  aria-label={meta?.starred
                    ? t("menu:deckTile.unstarDeck", { name })
                    : t("menu:deckTile.starDeck", { name })}
                  title={meta?.starred
                    ? t("menu:deckTile.unstarDeck", { name })
                    : t("menu:deckTile.starDeck", { name })}
                  className="flex w-11 shrink-0 items-center justify-center rounded-[10px] bg-white/[0.04] transition-colors hover:bg-amber-400/15"
                >
                  <StarIcon filled={!!meta?.starred} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        onClick={onBrowseAll}
        aria-expanded={browseOpen}
        className="self-start rounded-[8px] px-1 py-1 text-sm font-medium text-ember underline-offset-4 hover:underline"
      >
        {browseOpen
          ? t("gameSetup.quick.hideAll")
          : t("gameSetup.quick.browseAll", { count: names.length })}
      </button>
    </div>
  );
}
