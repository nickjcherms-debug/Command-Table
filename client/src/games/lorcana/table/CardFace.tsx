import { useTranslation } from "react-i18next";

import type { CardInfo, CardView } from "../engine/types";

/** One card: its image when the seat can see it, a back when it cannot. */
export function CardFace({
  card,
  info,
  selected = false,
  actionable = false,
  onSelect,
  size = "md",
}: {
  card: CardView;
  info?: CardInfo;
  selected?: boolean;
  actionable?: boolean;
  onSelect?: () => void;
  size?: "sm" | "md";
}) {
  const { t } = useTranslation("lorcana");
  const width = size === "sm" ? "w-14" : "w-[var(--m-card,5.75rem)]";
  if (!card.definitionId) {
    return (
      <div
        role="img"
        aria-label={t("card.hidden")}
        className={`${width} aspect-[5/7] shrink-0 rounded-md border border-[#e8c46a]/50 bg-[radial-gradient(circle,#2a3f86,#13204a)]`}
      />
    );
  }
  const name = info ? (info.version ? `${info.name} – ${info.version}` : info.name) : card.definitionId;
  const status = [
    card.exerted && t("card.exerted"),
    card.drying && t("card.drying"),
    card.damage > 0 && t("card.damage", { n: card.damage }),
  ].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      onClick={onSelect}
      data-card-id={card.id}
      data-lens-name={name}
      data-lens-text={info?.text}
      aria-description={info?.text || undefined}
      aria-pressed={selected}
      aria-label={status ? `${name} (${status})` : name}
      className={`relative ${width} aspect-[5/7] shrink-0 rounded-md transition-transform ${card.exerted ? (size === "sm" ? "rotate-90 mx-3" : "mx-[calc(var(--m-card,5.75rem)*.2)] rotate-90") : ""} ${
        selected ? "ring-2 ring-[#f3d993]" : actionable ? "ring-1 ring-[#e8c46a]/70 hover:-translate-y-1" : ""
      }`}
    >
      {info?.imageUrl ? (
        <img src={info.imageUrl} alt="" loading="lazy" className={`h-full w-full rounded-md object-cover ${card.drying ? "opacity-80" : ""}`} />
      ) : (
        <span className="flex h-full w-full items-center justify-center rounded-md bg-[#1d2d63] p-1 text-center text-[10px] leading-tight text-[#f4ecd6]">{name}</span>
      )}
      {card.damage > 0 && (
        <span className="absolute -right-1 -top-1 min-w-6 rounded-full bg-red-700 px-1 text-xs font-bold text-white">{card.damage}</span>
      )}
      {card.drying && (
        <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] text-[#f3d993]">{t("card.drying")}</span>
      )}
    </button>
  );
}
