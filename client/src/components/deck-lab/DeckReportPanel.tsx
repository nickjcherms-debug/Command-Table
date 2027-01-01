import { useTranslation } from "react-i18next";

import type { DeckLabRecord } from "../../constants/storage";
import { useDeckReport } from "../../hooks/useDeckReport";
import type { ParsedDeck } from "../../services/deckParser";
import { fairShareVerdict } from "../../services/deckLab/winRate";
import type { DeckFinding, DeckMeasure } from "../../types/deckReport";

const isGap = ({ verdict }: DeckFinding) => verdict === "too_low" || verdict === "too_high";

/** What the deck does well and where it is lacking, as the engine judges it. */
export function DeckReportPanel({ deck, commanders, lab }: { deck: ParsedDeck; commanders: string[]; lab: DeckLabRecord | null }) {
  const { t } = useTranslation("deck-builder");
  const state = useDeckReport(deck, commanders);
  if (commanders.length === 0) return <p className="text-sm text-rune">{t("report.needsCommander")}</p>;
  if (state.status === "loading") return <p role="status" className="text-sm text-rune">{t("report.loading")}</p>;
  if (state.status === "unavailable") return <p className="text-sm text-rune">{t("lab.engineUnavailable")}</p>;

  const { findings, unknown } = state.report;
  const strengths = findings.filter((finding) => finding.verdict === "strength");
  const gaps = findings.filter(isGap);
  const onTrack = findings.filter((finding) => finding.verdict === "on_track");
  const atTable = lab && fairShareVerdict(lab);
  const names = (list: DeckFinding[]) => list.map(({ area }) => t(`report.area.${area}`)).join(", ");

  return (
    <div className="flex flex-col gap-4">
      <p>
        {strengths.length > 0 && `${t("report.doesWell", { areas: names(strengths) })} `}
        {gaps.length > 0 ? t("report.lacks", { areas: names(gaps) }) : t("report.noGaps")}
      </p>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Findings title={t("report.strengths")} empty={t("report.noStrengths")} findings={strengths} accent="border-emerald-400/70">
          {atTable === "above" && <li className="border-l-[3px] border-emerald-400/70 pl-3 text-sm">{t("report.aboveShare")}</li>}
        </Findings>
        <Findings title={t("report.gaps")} empty={t("report.noGaps")} findings={gaps} accent="border-amber-400/80">
          {atTable === "below" && <li className="border-l-[3px] border-amber-400/80 pl-3 text-sm">{t("report.belowShare")}</li>}
        </Findings>
      </div>
      {onTrack.length > 0 && <p className="text-sm text-rune">{t("report.onTrack", { areas: names(onTrack) })}</p>}
      {unknown.length > 0 && <p className="text-sm text-rune">{t("lab.supportUnknown", { cards: unknown.join(", ") })}</p>}
      <p className="text-xs text-rune">{t("report.note")}</p>
    </div>
  );
}

function Findings({ title, empty, findings, accent, children }: { title: string; empty: string; findings: DeckFinding[]; accent: string; children: React.ReactNode }) {
  const { t } = useTranslation("deck-builder");
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="font-book text-lg">{title}</h3>
      <ul className="flex flex-col gap-3">
        {findings.length === 0 && !children && <li className="text-sm text-rune">{empty}</li>}
        {findings.map((finding) => (
          <li key={finding.area} className={`border-l-[3px] pl-3 text-sm ${accent}`}>
            <strong className="block">{t(`report.area.${finding.area}`)}</strong>
            <FindingText finding={finding} />
            {finding.cards.length > 0 && (
              <details className="mt-1 text-rune">
                <summary className="min-h-8 cursor-pointer content-center">{t("report.showCards")}</summary>
                {finding.cards.join(", ")}
              </details>
            )}
          </li>
        ))}
        {children}
      </ul>
    </section>
  );
}

function FindingText({ finding: { area, verdict, measure } }: { finding: DeckFinding }) {
  const { t } = useTranslation("deck-builder");
  const never = measure.unit === "turn" && measure.value === null;
  const color = measure.unit === "color_share" ? t(`deckList.colorGroup.${measure.color}`) : undefined;
  // Only the verdicts an area can reach have a sentence (deck_report.rs); "on_track" is listed by name.
  const key = `report.finding.${area}.${verdict}` as "report.finding.lands.strength";
  return <span>{t(never ? "report.finding.commander_timing.never" : key, { ...shown(measure), color })}</span>;
}

/** The measure's numbers in the unit a player reads. */
function shown(measure: DeckMeasure): { value: string; low: string; high: string } {
  const format = measure.unit === "mana_value" ? (n: number) => (n / 100).toFixed(2) : String;
  return { value: format(measure.value ?? 0), low: format(measure.low), high: format(measure.high) };
}
