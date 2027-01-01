import { useTranslation } from "react-i18next";

import { getDeckMeta } from "../../constants/storage";
import { gamesIn, libraryStats, MIN_GAMES_TO_RANK, winShare } from "../../services/deckStats";

/** Finished-game totals over the player's own decks, above the My Decks grid. */
export function DeckLibraryStats({ names }: { names: readonly string[] }) {
  const { t } = useTranslation("menu");
  const stats = libraryStats(names, getDeckMeta);
  if (!stats) return names.length > 0 ? <p className="text-sm text-slate-400">{t("myDecks.stats.none")}</p> : null;
  const rate = (share: number) => `${Math.round(share * 100)}%`;
  const facts: [string, string, string][] = [
    [t("myDecks.stats.winRate"), rate(winShare(stats)!), t("deckTile.recordWithDraws", { ...stats })],
    [t("myDecks.stats.games"), String(stats.games), t("myDecks.stats.decksPlayed", { value: stats.decksPlayed, total: names.length })],
    [t("myDecks.stats.mostPlayed"), stats.mostPlayed?.name ?? "—", stats.mostPlayed ? t("myDecks.stats.gameCount", { value: gamesIn(stats.mostPlayed.record) }) : ""],
    [
      t("myDecks.stats.best"),
      stats.best?.name ?? "—",
      stats.best ? rate(winShare(stats.best.record)!) : t("myDecks.stats.bestNeeds", { value: MIN_GAMES_TO_RANK }),
    ],
  ];
  return (
    <dl aria-label={t("myDecks.stats.label")} className="grid w-full grid-cols-2 gap-2 lg:grid-cols-4">
      {facts.map(([label, value, detail]) => (
        <div key={label} className="min-w-0 rounded-xl bg-black/25 px-3 py-2 ring-1 ring-ember/25">
          <dt className="text-[11px] uppercase tracking-[0.14em] text-slate-400">{label}</dt>
          <dd className="min-w-0">
            <span className="block truncate font-display text-lg font-semibold text-white" title={value}>{value}</span>
            <span className="text-xs tabular-nums text-slate-400">{detail}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
