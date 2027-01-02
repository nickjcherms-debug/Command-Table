import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";

import type { CardInfo, DigivolutionSourceView, PermanentView } from "../engine/types";
import { CardFace } from "./CardFace";
import { colorHex } from "./colors";

const STRIP = 30;

interface PermanentStackProps {
  permanent: PermanentView;
  cards: Record<string, CardInfo>;
  width: number;
  selected: boolean;
  actionable: boolean;
  onSelect: () => void;
  onInspect: (cardId: string) => void;
}

/**
 * A Digimon with its digivolution cards (issue #38): the top card drawn whole, and
 * under it one strip per digivolution card, newest first with the Digi-Egg last.
 * Each strip shows the card's level and inherited effect. None ever collapse, and
 * a suspended Digimon turns as a whole stack. The order comes from the engine
 * (`permanent.sources`); this only draws it.
 */
export function PermanentStack({ permanent, cards, width, selected, actionable, onSelect, onInspect }: PermanentStackProps) {
  const { t } = useTranslation("digimon");
  const sources = permanent.sources ?? [];
  const cardHeight = Math.round((width * 88) / 63);
  const height = cardHeight + sources.length * STRIP;
  const top = cards[permanent.topCard.cardId ?? ""];
  const keywords = [...new Set([...permanent.keywords, ...permanent.grantedKeywords])];
  const turned = permanent.isSuspended;

  return (
    <motion.div
      layout
      data-card-id={permanent.permanentId}
      initial={{ opacity: 0, y: -12, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
      style={{ width: turned ? height : width, height: turned ? width : height }}
      className="relative shrink-0"
    >
      <motion.button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`${top?.name ?? "?"}${permanent.currentDP > 0 ? `, ${t("table.dp", { dp: permanent.currentDP })}` : ""}${turned ? `, ${t("table.suspended")}` : ""}`}
        animate={{ rotate: turned ? 90 : 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        style={{ width, height, left: turned ? (height - width) / 2 : 0, top: turned ? (width - height) / 2 : 0 }}
        className={`absolute flex flex-col rounded-[7px] text-left outline-none ${
          selected ? "ring-2 ring-[var(--d-39ff88,#39ff88)] shadow-[0_0_18px_var(--d-39ff88,rgba(57,255,136,0.55))]" : actionable ? "ring-1 ring-[var(--d-39ff88,#39ff88)]/70" : ""
        }`}
      >
        <span className="relative block" onMouseEnter={() => permanent.topCard.cardId && onInspect(permanent.topCard.cardId)}>
          <CardFace info={top} width={width} />
          {permanent.currentDP > 0 && (
            <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 font-['JetBrains_Mono_Variable'] text-[11px] font-bold text-[#39ff88]">
              {permanent.currentDP}
            </span>
          )}
          {keywords.length > 0 && (
            <span className="absolute left-1 top-1 flex max-w-[90%] flex-wrap gap-0.5">
              {keywords.slice(0, 3).map((keyword) => (
                <span key={keyword} className="rounded bg-black/80 px-1 text-[9px] uppercase tracking-wide text-[#22d3ee]">
                  {keyword}
                </span>
              ))}
            </span>
          )}
        </span>
        {sources.map((source) => (
          <SourceStrip key={source.instanceId} source={source} info={source.cardId ? cards[source.cardId] : undefined} width={width} onInspect={onInspect} />
        ))}
      </motion.button>
    </motion.div>
  );
}

function SourceStrip({
  source,
  info,
  width,
  onInspect,
}: {
  source: DigivolutionSourceView;
  info: CardInfo | undefined;
  width: number;
  onInspect: (cardId: string) => void;
}) {
  const { t } = useTranslation("digimon");
  const image = info?.imageUrls[0];
  return (
    <span
      style={{ width, height: STRIP, borderColor: colorHex(info?.colors[0]) }}
      className="relative -mt-px flex items-center gap-1 overflow-hidden rounded-b-[6px] border border-t-0 bg-[#0b1611] px-1"
      title={source.faceUp ? `${source.name ?? ""}${source.inheritedEffectText ? ` — ${source.inheritedEffectText}` : ""}` : t("table.faceDown")}
      onMouseEnter={() => source.cardId && onInspect(source.cardId)}
    >
      {image && (
        <img src={image} alt="" aria-hidden="true" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover object-bottom opacity-35" />
      )}
      <span className="relative shrink-0 rounded bg-black/75 px-1 font-['JetBrains_Mono_Variable'] text-[9px] font-bold text-[#d9ffe9]">
        {source.faceUp ? (source.level !== null ? `Lv.${source.level}` : "—") : "?"}
      </span>
      <span className="relative line-clamp-2 text-[9px] leading-[1.1] text-[#e6fff2] [text-shadow:0_1px_2px_#000]">
        {source.faceUp ? source.inheritedEffectText || source.name || "" : t("table.faceDown")}
      </span>
    </span>
  );
}
