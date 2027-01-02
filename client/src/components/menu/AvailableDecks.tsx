import { Fragment, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { FEED_REGISTRY, feedKind, type FeedKind } from "../../data/feedRegistry";
import { useFeedCacheSnapshot } from "../../services/feedPersistence";
import type { DeckCatalogCandidate } from "../../services/deckCatalog";
import { listSubscriptions } from "../../services/feedService";
import type { FeedDeck } from "../../types/feed";
import { menuButtonClass } from "./buttonStyles";
import { DeckSection } from "./DeckSection";
import { FeedAttribution } from "./FeedAttribution";

type AvailableKind = FeedKind | "precon";
const FEED_KINDS: FeedKind[] = ["starter", "tournament", "other"];
const PRECON_PAGE_SIZE = 12;
const GRID = "grid w-full gap-4 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]";

interface AvailableDecksProps {
  /** Every preconstructed deck not already saved, newest first. */
  precons: DeckCatalogCandidate[];
  renderFeedDeck: (deck: FeedDeck) => ReactNode;
  renderPrecon: (candidate: DeckCatalogCandidate) => ReactNode;
  onBrowsePrecons: () => void;
  isCollapsed: (sectionId: string) => boolean;
  onToggleCollapsed: (sectionId: string) => void;
}

/** Decks anyone can use, kept apart by where they come from: starters, tournament lists, other feeds and precons. */
export function AvailableDecks({ precons, renderFeedDeck, renderPrecon, onBrowsePrecons, isCollapsed, onToggleCollapsed }: AvailableDecksProps) {
  const { t } = useTranslation("menu");
  const feedCache = useFeedCacheSnapshot();
  const [shown, setShown] = useState<AvailableKind | "all">("all");
  const [preconCount, setPreconCount] = useState(PRECON_PAGE_SIZE);

  const feeds = listSubscriptions().map((sub) => {
    const feed = feedCache[sub.sourceId] ?? null;
    return { sub, feed, decks: [...(feed?.decks ?? [])].sort((a, b) => a.name.localeCompare(b.name)) };
  });
  const groups = FEED_KINDS.map((kind) => ({ kind, feeds: feeds.filter(({ sub }) => feedKind(sub.sourceId) === kind) }))
    .filter((group) => group.feeds.length > 0);
  const kinds: { kind: AvailableKind; count: number }[] = [
    ...groups.map((group) => ({ kind: group.kind, count: group.feeds.reduce((sum, { decks }) => sum + decks.length, 0) })),
    ...(precons.length > 0 ? [{ kind: "precon" as const, count: precons.length }] : []),
  ];
  // Unsubscribing from the last feed of the kind on screen falls back to everything.
  const active = kinds.some(({ kind }) => kind === shown) ? shown : "all";
  const shows = (kind: AvailableKind) => active === "all" || active === kind;

  const chip = (value: AvailableKind | "all", label: string, count: number) => (
    <button
      key={value}
      type="button"
      aria-pressed={active === value}
      onClick={() => setShown(value)}
      className={`min-h-11 rounded-full px-4 text-xs font-medium transition-colors sm:min-h-8 ${
        active === value ? "bg-white/15 text-white ring-1 ring-white/30" : "text-slate-400 ring-1 ring-white/10 hover:text-white"
      }`}
    >
      {label} <span className="tabular-nums text-slate-500">{count}</span>
    </button>
  );
  const heading = (kind: AvailableKind) => (
    <div>
      <h3 className="text-base font-semibold text-white">{t(`availableDecks.kind.${kind}`)}</h3>
      <p className="mt-0.5 text-xs text-slate-400">{t(`availableDecks.about.${kind}`)}</p>
    </div>
  );

  return (
    <div className="flex w-full flex-col gap-8">
      {kinds.length > 1 && (
        <div role="group" aria-label={t("availableDecks.filter")} className="flex flex-wrap gap-2">
          {chip("all", t("myDecks.filterAll"), kinds.reduce((sum, { count }) => sum + count, 0))}
          {kinds.map(({ kind, count }) => chip(kind, t(`availableDecks.kind.${kind}`), count))}
        </div>
      )}

      {groups.length === 0 && (
        <div className="flex w-full flex-col items-center justify-center gap-4 rounded-[20px] border border-dashed border-white/10 bg-black/12 px-6 py-12 text-center">
          <div className="text-lg font-medium text-white">{t("subscriptions.emptyTitle")}</div>
          <div className="max-w-md text-sm leading-6 text-slate-400">{t("subscriptions.emptyDescription")}</div>
        </div>
      )}

      {groups.filter(({ kind }) => shows(kind)).map((group) => (
        <section key={group.kind} className="flex flex-col gap-4">
          {heading(group.kind)}
          {group.feeds.map(({ sub, feed, decks }) => {
            const sectionId = `feed:${sub.sourceId}`;
            const attribution = FEED_REGISTRY.find((source) => source.id === sub.sourceId)?.attribution;
            return (
              <Fragment key={sub.sourceId}>
                <DeckSection
                  title={feed?.name ?? sub.sourceId}
                  count={decks.length}
                  collapsed={isCollapsed(sectionId)}
                  onToggleCollapsed={() => onToggleCollapsed(sectionId)}
                >
                  <p className="-mt-2 mb-3 text-xs text-slate-500">
                    {feed?.description} {t("subscriptions.feedMeta", { count: decks.length, date: new Date(sub.lastRefreshedAt).toLocaleDateString() })}
                    {sub.error && <span className="ml-2 text-red-400">{t("subscriptions.error", { error: sub.error })}</span>}
                  </p>
                  <div className={GRID}>{decks.map(renderFeedDeck)}</div>
                </DeckSection>
                {/* A credit the data provider asks for: shown even while its decks are folded away. */}
                {attribution && <FeedAttribution attribution={attribution} />}
              </Fragment>
            );
          })}
        </section>
      ))}

      {precons.length > 0 && shows("precon") && (
        <section className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            {heading("precon")}
            <button type="button" onClick={onBrowsePrecons} className={menuButtonClass({ tone: "neutral", size: "sm" })}>
              {t("myDecks.browseAll")}
            </button>
          </div>
          <div className={GRID}>{precons.slice(0, preconCount).map(renderPrecon)}</div>
          {preconCount < precons.length && (
            <button
              type="button"
              onClick={() => setPreconCount((count) => count + PRECON_PAGE_SIZE)}
              className={`${menuButtonClass({ tone: "neutral", size: "sm" })} self-center`}
            >
              {t("myDecks.loadMore")}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
