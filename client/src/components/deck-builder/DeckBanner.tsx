import { useTranslation } from "react-i18next";

import type { DeckSizeRule } from "../../adapter/types";
import { useCardImage } from "../../hooks/useCardImage";
import type { DeckEntry } from "../../services/deckParser";
import type { DefaultPrintingPolicy } from "../../services/deckOrganizer";
import type { CommanderBracket } from "../../types/bracket";
import type { BracketEstimate } from "../../types/bracketEstimate";
import type { DeckColorDistributionEntry } from "../../services/deckCompatibility";
import { BracketEstimateChip, ManualBracketChip } from "./BracketEstimateChip";
import { ColorDistribution } from "./ColorDistribution";
import { useDeckEntryPrinting } from "./deckGrouping";
import { PrintingPolicyPicker } from "./PrintingPolicyPicker";

const CURVE_LABELS = ["0", "1", "2", "3", "4", "5", "6+"];

interface DeckBannerProps {
  deckName: string;
  formatLabel: string;
  commander?: DeckEntry;
  cardCount: number;
  deckSizeRule: DeckSizeRule;
  isCommander: boolean;
  estimate: BracketEstimate | null;
  manualBracket: CommanderBracket | null;
  cmcValues: number[];
  colorDistribution: readonly DeckColorDistributionEntry[];
  defaultPrinting?: DefaultPrintingPolicy;
  onSetDefaultPrinting: (policy: DefaultPrintingPolicy | undefined) => void;
}

/** Archidekt-style deck header: commander art, name, bracket and quick stats. */
export function DeckBanner({
  deckName,
  formatLabel,
  commander,
  cardCount,
  deckSizeRule,
  isCommander,
  estimate,
  manualBracket,
  cmcValues,
  colorDistribution,
  defaultPrinting,
  onSetDefaultPrinting,
}: DeckBannerProps) {
  const { t } = useTranslation("deck-builder");
  const buckets = new Array<number>(CURVE_LABELS.length).fill(0);
  for (const cmc of cmcValues) buckets[Math.min(Math.floor(cmc), CURVE_LABELS.length - 1)] += 1;
  const tallest = Math.max(...buckets, 1);
  const sizeText = deckSizeRule.type === "Exactly"
    ? t("organizer.cardCountOf", { count: cardCount, size: deckSizeRule.data })
    : t("organizer.cardCountMin", { count: cardCount, size: deckSizeRule.data });

  return (
    <div data-deck-banner className="flex shrink-0 flex-wrap items-stretch gap-4 border-b border-white/8 bg-black/24 px-4 py-3">
      {commander && <CommanderArt entry={commander} />}
      <div className="flex min-w-[12rem] flex-1 flex-col justify-center gap-1.5">
        <div className="text-[10px] uppercase tracking-[0.2em] text-slate-400">{formatLabel}</div>
        <h2 className="truncate text-xl font-semibold text-white">{deckName.trim() || t("organizer.untitled")}</h2>
        {commander && <div className="truncate text-sm text-slate-300">{t("organizer.commanderLine", { name: commander.name })}</div>}
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-white/12 bg-black/30 px-2 py-0.5 text-[11px] text-slate-200">{sizeText}</span>
          {isCommander && (manualBracket !== null
            ? <ManualBracketChip bracket={manualBracket} />
            : <BracketEstimateChip tier={estimate?.tier ?? null} />)}
        </div>
      </div>
      <div className="flex min-w-[10rem] flex-col justify-end gap-1" aria-label={t("organizer.curveLabel")} role="img">
        <div className="text-[10px] uppercase tracking-[0.2em] text-slate-400">{t("organizer.curveLabel")}</div>
        <div className="flex h-14 items-end gap-1" aria-hidden="true">
          {buckets.map((count, index) => (
            <div key={CURVE_LABELS[index]} className="flex w-5 flex-col items-center justify-end gap-0.5">
              <span className="text-[9px] text-slate-300">{count || ""}</span>
              <div className="w-full rounded-t bg-sky-400/80" style={{ height: `${Math.round((count / tallest) * 36)}px` }} />
            </div>
          ))}
        </div>
        <div className="flex gap-1 text-[9px] text-slate-500" aria-hidden="true">
          {CURVE_LABELS.map((label) => <span key={label} className="w-5 text-center">{label}</span>)}
        </div>
      </div>
      {colorDistribution.length > 0 && (
        <div className="flex min-w-[9rem] flex-col justify-center">
          <ColorDistribution distribution={colorDistribution} presentation="compact" />
        </div>
      )}
      <div className="flex min-w-[12rem] flex-col justify-center gap-1">
        <div className="text-[10px] uppercase tracking-[0.2em] text-slate-400">{t("organizer.defaultPrinting")}</div>
        <PrintingPolicyPicker
          key={JSON.stringify(defaultPrinting ?? null)}
          value={defaultPrinting}
          allowNone
          applyLabel={t("organizer.applyDefault")}
          onApply={onSetDefaultPrinting}
        />
      </div>
    </div>
  );
}

function CommanderArt({ entry }: { entry: DeckEntry }) {
  const { scryfallId } = useDeckEntryPrinting(entry);
  const { src, advanceFailedSource } = useCardImage(entry.name, {
    size: "art_crop", sourcePrinting: entry.sourcePrinting, scryfallId,
  });
  return src ? (
    <img
      src={src}
      alt=""
      onError={() => advanceFailedSource?.(src)}
      className="h-24 w-36 shrink-0 rounded-xl border border-white/12 object-cover"
    />
  ) : (
    <div className="h-24 w-36 shrink-0 animate-pulse rounded-xl bg-slate-800" aria-hidden="true" />
  );
}
