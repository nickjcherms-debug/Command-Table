import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, ProjectedCard } from "../engine/types";
import { CARD_SIZES, type CardSize } from "./cardSizes";

/**
 * One card on the One Piece table: its art when the card database has an
 * image, otherwise its name. Hidden cards (the other hand, Life) show a plain
 * back. Display only; power and attached DON!! are the engine's current values.
 */
export function OnePieceCard({
  card,
  info,
  actionable = false,
  selected = false,
  onSelect,
  size = "md",
}: {
  card: ProjectedCard;
  info: CardInfo | undefined;
  actionable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  size?: CardSize;
}) {
  const { t } = useTranslation("onepiece");
  // An image that fails to load (offline, blocked host) falls back to the name.
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const frame = `${CARD_SIZES[size]} aspect-[5/7] shrink-0 overflow-hidden rounded-md border`;

  if (card.hidden || !card.instanceId) {
    return (
      <div
        aria-label={t("card.faceDown")}
        className={`${frame} border-[#f2c14e]/30 bg-[radial-gradient(circle_at_50%_40%,#1f3b5c,#0d1b2a_70%)]`}
      />
    );
  }

  const name = card.name ?? info?.name ?? t("card.unknown");
  const ring = selected
    ? "border-[#f2c14e] ring-2 ring-[#f2c14e]"
    : actionable
      ? "border-[#f2c14e] shadow-[0_0_10px_rgba(242,193,78,0.6)]"
      : "border-[#f3ead8]/25";

  const label = [
    name,
    card.rested ? t("card.rested") : null,
    card.power !== null ? t("card.power", { n: card.power }) : null,
    card.attachedDon > 0 ? t("card.don", { n: card.attachedDon }) : null,
    actionable ? t("card.canAct") : null,
  ]
    .filter(Boolean)
    .join(", ");
  const className = `${frame} relative bg-[#13263b] text-left transition ${ring} ${card.rested ? "rotate-12 opacity-70" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2c14e]`;
  const face = (
    <>
      {info?.image && failedImage !== info.image ? (
        <img src={info.image} alt="" loading="lazy" onError={() => setFailedImage(info.image)} className="h-full w-full object-cover" />
      ) : (
        <span className="block p-1.5 text-[11px] leading-tight text-[#f3ead8]">{name}</span>
      )}
      {card.power !== null && card.zone !== "hand" && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 bg-black/75 px-1 text-center text-[11px] font-semibold tabular-nums text-[#f3ead8]">
          {card.power}
        </span>
      )}
      {card.attachedDon > 0 && (
        <span aria-hidden="true" className="absolute right-0.5 top-0.5 rounded bg-[#6b3fa0] px-1 text-[10px] font-semibold text-white">
          +{card.attachedDon}
        </span>
      )}
    </>
  );
  // A card inside another control (a prompt answer) is a picture, not a second button.
  if (!onSelect) {
    return (
      <div role="img" aria-label={label} className={className}>
        {face}
      </div>
    );
  }
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected} aria-label={label} className={className}>
      {face}
    </button>
  );
}
