import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, CardView } from "../engine/types";

const SIZES = {
  sm: "w-(--m-pile)",
  md: "w-(--m-card)",
  fill: "w-full",
} as const;

/**
 * One card on the Gundam table: its art when the card database has an image,
 * otherwise its name. Rested (exhausted) cards turn sideways. Display only;
 * AP, HP and damage are the engine's current values.
 */
export function GundamCard({
  card,
  info,
  pilot,
  actionable = false,
  selected = false,
  onSelect,
  size = "md",
}: {
  card: CardView;
  info: CardInfo | undefined;
  /** Name of the paired pilot, if any. */
  pilot?: string;
  actionable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  size?: keyof typeof SIZES;
}) {
  const { t } = useTranslation("gundam");
  // An image that fails to load (offline, blocked host) falls back to the name.
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const name = info?.name ?? t("card.unknown");
  const ring = selected
    ? "border-(--m-accent) ring-3 ring-(--m-accent)"
    : actionable
      ? "border-(--m-accent) shadow-[0_0_14px_var(--m-accent)]"
      : "border-[#8fae7c]";

  return (
    <button
      type="button"
      onClick={onSelect}
      data-card-id={card.id}
      data-lens-name={name}
      data-lens-text={info?.text}
      aria-description={info?.text || undefined}
      aria-pressed={selected}
      aria-label={[
        name,
        card.exhausted ? t("card.rested") : null,
        card.ap !== undefined ? t("card.ap", { n: card.ap }) : null,
        card.hp !== undefined ? t("card.hp", { n: card.hp }) : null,
        card.damage > 0 ? t("card.damage", { n: card.damage }) : null,
        pilot ? t("card.pilot", { name: pilot }) : null,
        actionable ? t("card.canAct") : null,
      ]
        .filter(Boolean)
        .join(", ")}
      className={`${SIZES[size]} relative aspect-[5/7] shrink-0 overflow-hidden rounded-md border bg-[#1c2a18] text-left transition ${ring} ${card.exhausted ? "scale-[.78] rotate-90 xl:mx-[calc(var(--m-card)*.2)] xl:scale-100" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}
    >
      {info?.image && failedImage !== info.image ? (
        <img src={info.image} alt="" loading="lazy" onError={() => setFailedImage(info.image)} className="h-full w-full object-cover" />
      ) : (
        <span className="block p-1.5 text-[11px] leading-tight text-[#e8f8dc]">{name}</span>
      )}
      {pilot && (
        <span aria-hidden="true" className="absolute inset-x-0 top-0 truncate bg-(--m-chip) px-1 text-[10px] text-(--m-accent)">✦ {pilot}</span>
      )}
      {(card.ap !== undefined || card.hp !== undefined) && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 flex justify-between bg-black/70 px-1 text-[11px] font-semibold tabular-nums text-[#e8f8dc]">
          <span>{card.ap !== undefined ? `AP${card.ap}` : ""}</span>
          <span>
            {card.hp !== undefined ? `HP${card.hp}` : ""}
            {card.damage > 0 && <span className="text-[#ff8f8f]"> −{card.damage}</span>}
          </span>
        </span>
      )}
    </button>
  );
}
