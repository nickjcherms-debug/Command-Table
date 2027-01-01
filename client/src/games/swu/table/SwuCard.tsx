import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, CardView } from "../engine/types";

/** The six aspects' colors, for the stripe along a card's top edge. */
const ASPECT_COLOR: Record<string, string> = {
  vigilance: "#3b82f6",
  command: "#22c55e",
  aggression: "#ef4444",
  cunning: "#eab308",
  heroism: "#e5e7eb",
  villainy: "#1f2937",
};

const SIZES = {
  sm: { width: "w-(--m-pile)", shape: "aspect-[5/7]" },
  md: { width: "w-(--m-card)", shape: "aspect-[5/7]" },
  /** Leaders and bases lie on their side, as on the paper mat. */
  wide: { width: "w-[calc(var(--m-card)*1.4)]", shape: "aspect-[7/4]" },
} as const;

/**
 * One card on the Star Wars: Unlimited table: its picture, or its name, aspects
 * and cost when there is none, with current power, HP and damage, exhausted
 * (turned), and any upgrades. A face-down card shows its back. Display only: every value is the engine's.
 */
export function SwuCard({
  card,
  info,
  pick,
  inspect,
  size = "md",
}: {
  card: CardView;
  info: CardInfo | undefined;
  /** Clicks a card the engine lets be clicked now (this one or an upgrade on it). */
  pick?: (uuid: string) => void;
  /** Shows a card's text in the side panel. */
  inspect?: (card: CardView) => void;
  size?: keyof typeof SIZES;
}) {
  const { t } = useTranslation("swu");
  // A picture that fails to load (offline, blocked host) falls back to the text.
  const [failedImage, setFailedImage] = useState<string | null>(null);
  // The publisher stores many leaders and bases turned on their side; those are turned back.
  const [sidewaysImage, setSidewaysImage] = useState<string | null>(null);
  if (!card.name) {
    return (
      <div
        role="img"
        aria-label={t("card.hidden")}
        className={`${SIZES[size].width} ${SIZES[size].shape} shrink-0 rounded-md border border-[#3a4660] bg-[repeating-linear-gradient(45deg,#141b2b,#141b2b_6px,#1b2438_6px,#1b2438_12px)]`}
      />
    );
  }
  const aspects = card.aspects ?? info?.aspects ?? [];
  const label = [
    card.name,
    info?.subtitle,
    card.exhausted ? t("card.exhausted") : null,
    card.power !== undefined ? t("card.power", { n: card.power }) : null,
    card.hp !== undefined ? t("card.hp", { n: card.hp }) : null,
    card.damage ? t("card.damage", { n: card.damage }) : null,
    card.sentinel ? t("card.sentinel") : null,
    card.selectable ? t("card.canPick") : null,
    card.selected ? t("card.selected") : null,
    card.unimplemented ? t("card.unimplemented") : null,
  ]
    .filter(Boolean)
    .join(", ");
  const rules = [info?.text, info?.deployBox, info?.epicAction].filter(Boolean).join("\n");
  // A leader shows its other side once deployed, or once flipped to its other name.
  const flipped = card.zone !== "base" || card.name !== info?.title;
  const image = flipped && info?.types.includes("leader") ? info.backImage : info?.image;
  const art = image && image !== failedImage ? image : null;
  const ring = card.selected
    ? "border-[#ffd166] ring-2 ring-[#ffd166]"
    : card.selectable
      ? "border-[#ffd166] shadow-[0_0_10px_rgba(255,209,102,0.55)]"
      : card.isAttacker || card.isDefender
        ? "border-[#ef4444]"
        : "border-[#3a4660]";

  return (
    <div className={`relative shrink-0 ${SIZES[size].width} ${card.exhausted ? "opacity-80" : ""}`}>
      <button
        type="button"
        onClick={() => (card.selectable && card.uuid ? pick?.(card.uuid) : inspect?.(card))}
        onMouseEnter={() => inspect?.(card)}
        onFocus={() => inspect?.(card)}
        aria-label={label}
        data-card-id={card.uuid}
        data-lens-name={card.name}
        data-lens-text={rules}
        aria-description={rules || undefined}
        aria-pressed={card.selected ?? undefined}
        className={`${SIZES[size].shape} relative flex w-full flex-col overflow-hidden rounded-md border bg-[#141b2b] text-left transition ${ring} ${card.exhausted ? "rotate-6" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166]`}
      >
        {art ? (
          <img src={art} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedImage(art)}
            onLoad={({ currentTarget: img }) => size === "wide" && img.naturalHeight > img.naturalWidth && setSidewaysImage(art)}
            className={art === sidewaysImage ? "match-sideways" : "absolute inset-0 h-full w-full object-cover object-top"} />
        ) : (
          <>
            <span aria-hidden="true" className="flex h-1.5 w-full shrink-0">
              {aspects.map((aspect, i) => (
                <span key={`${aspect}-${i}`} className="flex-1" style={{ background: ASPECT_COLOR[aspect] ?? "#64748b" }} />
              ))}
            </span>
            <span aria-hidden="true" className="flex items-start justify-between gap-1 px-1 pt-0.5">
              <span className="line-clamp-3 text-[11px] leading-tight text-[#e8ecf4]">{card.name}</span>
              {info?.cost != null && <span className="rounded bg-[#ffd166] px-1 text-[10px] font-bold text-black">{info.cost}</span>}
            </span>
          </>
        )}
        {(card.power !== undefined || card.hp !== undefined) && (
          <span aria-hidden="true" className="relative mt-auto flex w-full justify-between bg-black/75 px-1 text-[11px] font-semibold tabular-nums">
            <span className="text-[#ff8f8f]">{card.power ?? ""}</span>
            <span className="text-[#8fd3ff]">
              {card.hp ?? ""}
              {card.damage ? <span className="text-[#ff8f8f]"> −{card.damage}</span> : null}
            </span>
          </span>
        )}
      </button>
      {card.unimplemented && (
        <span aria-hidden="true" title={t("card.unimplemented")} className="absolute -right-1 -top-1 rounded-full bg-amber-600 px-1 text-[10px] text-black">!</span>
      )}
      {(card.capturedUnits?.length ?? 0) > 0 && (
        <ul aria-label={t("card.captured")} className="mt-0.5 flex w-full flex-col gap-0.5">
          {card.capturedUnits!.map((captive, i) => (
            <li key={captive.uuid ?? i}>
              <button
                type="button"
                onClick={() => (captive.selectable && captive.uuid ? pick?.(captive.uuid) : inspect?.(captive))}
                onFocus={() => inspect?.(captive)}
                className={`w-full truncate rounded px-1 text-left text-[10px] ${captive.selectable ? "bg-[#ffd166] text-black" : "bg-[#3b1d24]"}`}
              >
                ⛓ {captive.name ?? t("card.hidden")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {(card.upgrades?.length ?? 0) > 0 && (
        <ul aria-label={t("card.upgrades")} className="mt-0.5 flex w-full flex-col gap-0.5">
          {card.upgrades!.map((upgrade, i) => (
            <li key={upgrade.uuid ?? i}>
              <button
                type="button"
                onClick={() => (upgrade.selectable && upgrade.uuid ? pick?.(upgrade.uuid) : inspect?.(upgrade))}
                onFocus={() => inspect?.(upgrade)}
                className={`w-full truncate rounded px-1 text-left text-[10px] ${upgrade.selectable ? "bg-[#ffd166] text-black" : "bg-[#26314a]"}`}
              >
                + {upgrade.name ?? t("card.hidden")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
