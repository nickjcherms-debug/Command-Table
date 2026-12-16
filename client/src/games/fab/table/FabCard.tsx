import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, CardSlot } from "../engine/types";

const SIZES = {
  sm: "w-[64px]",
  md: "w-[92px]",
  lg: "w-[120px]",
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
      <div aria-label={t("card.faceDown")} className={`${frame} border-[#8c2a24]/60 bg-[repeating-linear-gradient(45deg,#2a1f1f,#2a1f1f_6px,#1a1414_6px,#1a1414_12px)]`} />
    );
  }

  const name = info?.name ?? t("card.unknown");
  const power = card.stats.power;
  const defense = card.stats.defense;
  const ring = selected
    ? "border-[#ff8a7f] ring-2 ring-[#ff8a7f]"
    : actionable
      ? "border-[#ff8a7f] shadow-[0_0_10px_rgba(255,138,127,0.55)]"
      : "border-[#8c2a24]/70";

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={[
        name,
        card.tapped ? t("card.tapped") : null,
        power !== undefined ? t("card.power", { n: power }) : null,
        defense !== undefined ? t("card.defense", { n: defense }) : null,
        actionable ? t("card.canAct") : null,
      ]
        .filter(Boolean)
        .join(", ")}
      className={`${frame} relative bg-[#2a1f1f] text-left transition ${ring} ${card.tapped ? "rotate-6 opacity-75" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8a7f]`}
    >
      {info?.image && failedImage !== info.image ? (
        <img src={info.image} alt="" loading="lazy" onError={() => setFailedImage(info.image)} className="h-full w-full object-cover" />
      ) : (
        <span className="block p-1.5 text-[11px] leading-tight text-[#eee3dc]">{name}</span>
      )}
      {(power !== undefined || defense !== undefined) && (
        <span className="absolute inset-x-0 bottom-0 flex justify-between bg-black/70 px-1 text-[11px] font-semibold tabular-nums text-[#eee3dc]">
          <span aria-hidden="true">{power !== undefined ? `⚔${power}` : ""}</span>
          <span aria-hidden="true">{defense !== undefined ? `⛨${defense}` : ""}</span>
        </span>
      )}
      {card.counters.length > 0 && (
        <span className="absolute right-0.5 top-0.5 rounded bg-black/75 px-1 text-[10px] text-[#ff8a7f]">
          {card.counters.map((counter) => `${counter.count} ${counter.name}`).join(" · ")}
        </span>
      )}
    </button>
  );
}
