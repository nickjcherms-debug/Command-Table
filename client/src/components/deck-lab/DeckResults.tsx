import { useTranslation } from "react-i18next";

import type { DeckLabRecord, DeckRecord, ResultTally } from "../../constants/storage";
import { labWinRange } from "../../services/deckLab/winRate";
import { gamesIn, winShare } from "../../services/deckStats";

const percent = (share: number) => `${Math.round(share * 100)}%`;
const FORM_COLORS = { win: "bg-emerald-500/80", loss: "bg-red-500/70", draw: "bg-slate-500" } as const;

/** One deck's finished games, and its AI-only Deck Lab games kept apart from them. */
export function DeckResults({ record, lab, labOutdated }: { record: DeckRecord | undefined; lab: DeckLabRecord | null; labOutdated: boolean }) {
  const { t } = useTranslation("deck-builder");
  const range = lab && labWinRange(lab);
  const rows: [string, ResultTally | undefined][] = [
    [t("results.all"), record],
    [t("results.ai"), record?.ai],
    [t("results.people"), record?.people],
  ];
  const shown = rows.filter((row): row is [string, ResultTally] => !!row[1] && gamesIn(row[1]) > 0);
  return (
    <div className="flex flex-col gap-3">
      {shown.length === 0 ? (
        <p className="text-sm text-rune">{t("results.none")}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map(([label, tally]) => (
            <div key={label} className="rounded-xl border border-rampart-edge bg-rampart/60 px-3 py-2">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-rune">{label}</dt>
              <dd>
                <span className="font-book text-2xl">{percent(winShare(tally)!)}</span>{" "}
                <span className="text-xs text-rune">{t("results.tally", { ...tally })}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {record?.recent && record.recent.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-rune">
          {t("results.recent")}
          <ol className="flex gap-1">
            {record.recent.map((outcome, i) => (
              <li key={i} className={`flex h-6 min-w-6 items-center justify-center rounded px-1 text-xs font-bold text-white ${FORM_COLORS[outcome]}`}>
                <abbr title={t(`results.${outcome}`)} className="no-underline">{t(`results.short.${outcome}`)}</abbr>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="text-sm text-rune">
        {labOutdated
          ? t("results.labOutdated")
          : lab && range
            ? t("results.lab", { wins: lab.wins, games: lab.counted, low: percent(range[0]), high: percent(range[1]) })
            : t(lab ? "results.labTooFew" : "results.labNone")}
      </p>
    </div>
  );
}
