import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { getDeckMeta, loadSavedDeck } from "../../constants/storage";
import { commanderNames } from "../../services/deckParser";
import { currentLabRecord } from "../../services/deckStats";
import { menuButtonClass } from "../menu/buttonStyles";
import { ModalPanelShell } from "../ui/ModalPanelShell";
import { DeckReportPanel } from "./DeckReportPanel";
import { DeckResults } from "./DeckResults";

/** "Analyze my deck": one saved deck's results, strengths and gaps. */
export function DeckAnalysisDialog({ deckName, onClose, onOpenLab }: { deckName: string; onClose: () => void; onOpenLab?: (deckName: string) => void }) {
  const { t } = useTranslation("deck-builder");
  const deck = useMemo(() => loadSavedDeck(deckName), [deckName]);
  const commanders = useMemo(() => commanderNames(deck?.commander), [deck]);
  if (!deck) return null;
  const meta = getDeckMeta(deckName);
  const lab = currentLabRecord(meta, deck);
  return (
    <ModalPanelShell title={deckName} eyebrow={t("report.title")} onClose={onClose} bodyClassName="flex flex-col gap-6 p-5 text-parchment">
      <section aria-labelledby="analysis-results" className="flex flex-col gap-3">
        <h3 id="analysis-results" className="text-xs font-bold uppercase tracking-[0.18em] text-ember">{t("results.title")}</h3>
        <DeckResults record={meta?.record} lab={lab} labOutdated={!!meta?.lab && !lab} />
      </section>
      <section aria-labelledby="analysis-report" className="flex flex-col gap-3">
        <h3 id="analysis-report" className="text-xs font-bold uppercase tracking-[0.18em] text-ember">{t("report.heading")}</h3>
        <DeckReportPanel deck={deck} commanders={commanders} lab={lab} />
      </section>
      {onOpenLab && (
        <button type="button" onClick={() => onOpenLab(deckName)} className={`${menuButtonClass({ tone: "neutral", size: "sm" })} self-start`}>
          {t("report.openLab")}
        </button>
      )}
    </ModalPanelShell>
  );
}
