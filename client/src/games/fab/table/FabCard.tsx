import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, CardSlot } from "../engine/types";

const SIZES = {
  sm: "w-(--m-pile)",
  md: "w-(--m-card)",
  /** The attack on the combat chain. */
  lg: "w-[calc(var(--m-card)*1.1)] lg:w-[calc(var(--m-card)*1.75)]",
  fill: "w-full",
} as const;

/**
 * One card on the Flesh and Blood table: its art when the card database has an
 * image, otherwise its name. Face-down cards show a plain back. Display only;
 * every number shown is the engine's current value.
 */
export function FabCard({
  card,
  info,
  actionable = false,
  selected = false,
  onSelect,
  size = "md",
}: {
  card: CardSlot;
  info: CardInfo | undefined;
  actionable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  size?: keyof typeof SIZES;
}) {
  const { t } = useTranslation("fab");
  // An image that fails to load (offline, blocked host) falls back to the name.
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const frame = `${SIZES[size]} aspect-[5/7] shrink-0 overflow-hidden rounded-md border`;

  if (!card) {
    return (
      <div aria-label={t("card.faceDown")} className={`${frame} match-back`} />
    );
  }

  const name = info?.name ?? t("card.unknown");
  const power = card.stats.power;
  const defense = card.stats.defense;
  const ring = selected
    ? "border-(--m-accent) ring-3 ring-(--m-accent)"
    : actionable
      ? "border-(--m-accent) shadow-[0_0_14px_var(--m-accent)]"
      : "border-[#8d8a83]";

  const label = [
        name,
        card.tapped ? t("card.tapped") : null,
        power !== undefined ? t("card.power", { n: power }) : null,
        defense !== undefined ? t("card.defense", { n: defense }) : null,
        actionable ? t("card.canAct") : null,
      ]
        .filter(Boolean)
        .join(", ");
  const box = `${frame} relative bg-[#33302c] text-left transition ${ring} ${card.tapped ? "rotate-90 scale-[.78]" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`;
  const face = (
    <>
      {info?.image && failedImage !== info.image ? (
        <img src={info.image} alt="" loading="lazy" onError={() => setFailedImage(info.image)} className="h-full w-full object-cover" />
      ) : (
        <span className="block p-1.5 text-[11px] leading-tight text-[#f3ece2]">{name}</span>
      )}
      {(power !== undefined || defense !== undefined) && (
        <span className="absolute inset-x-0 bottom-0 flex justify-between bg-black/70 px-1 text-[11px] font-semibold tabular-nums text-[#f3ece2]">
          <span aria-hidden="true">{power !== undefined ? `⚔${power}` : ""}</span>
          <span aria-hidden="true">{defense !== undefined ? `⛨${defense}` : ""}</span>
        </span>
      )}
      {card.counters.length > 0 && (
        <span className="absolute right-0.5 top-0.5 max-w-full truncate rounded bg-black/75 px-1 text-[10px] text-(--m-accent)">
          {card.counters.map((counter) => `${counter.count} ${counter.name}`).join(" · ")}
        </span>
      )}
    </>
  );
  // A card inside another control (the top of a pile) is a picture, not a second button.
  return onSelect ? (
    <button type="button" onClick={onSelect} aria-pressed={selected} aria-label={label} data-card-id={card.id} data-lens-name={name} data-lens-text={info?.text} aria-description={info?.text || undefined} className={box}>{face}</button>
  ) : (
    <span role="img" aria-label={label} data-card-id={card.id} data-lens-name={name} data-lens-text={info?.text} aria-description={info?.text || undefined} className={`${box} block`}>{face}</span>
  );
}
