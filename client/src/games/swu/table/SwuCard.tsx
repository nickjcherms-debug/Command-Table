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
  sm: "w-[70px] min-h-[56px]",
  md: "w-[78px] min-h-[96px] lg:w-24 lg:min-h-28 xl:w-28 xl:min-h-[14dvh]",
  /** Leaders and bases lie on their side, as on the paper mat. */
  wide: "w-32 min-h-[72px] lg:w-44 lg:min-h-[9dvh]",
} as const;

/**
 * One card on the Star Wars: Unlimited table. Text only (no art yet): name,
 * cost, power and HP, damage, exhausted (turned), and any upgrades. A face-down
 * card shows its back. Display only: every value is the engine's.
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
  if (!card.name) {
    return (
      <div
        role="img"
        aria-label={t("card.hidden")}
        className={`${SIZES[size]} shrink-0 rounded-md border border-[#3a4660] bg-[repeating-linear-gradient(45deg,#141b2b,#141b2b_6px,#1b2438_6px,#1b2438_12px)]`}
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
  const ring = card.selected
    ? "border-[#ffd166] ring-2 ring-[#ffd166]"
    : card.selectable
      ? "border-[#ffd166] shadow-[0_0_10px_rgba(255,209,102,0.55)]"
      : card.isAttacker || card.isDefender
        ? "border-[#ef4444]"
        : "border-[#3a4660]";

  return (
    <div className={`relative shrink-0 ${card.exhausted ? "opacity-80" : ""}`}>
      <button
        type="button"
        onClick={() => (card.selectable && card.uuid ? pick?.(card.uuid) : inspect?.(card))}
        onMouseEnter={() => inspect?.(card)}
        onFocus={() => inspect?.(card)}
        aria-label={label}
        data-lens-name={card.name}
        data-lens-text={rules}
        aria-description={rules || undefined}
        aria-pressed={card.selected ?? undefined}
        className={`${SIZES[size]} flex flex-col overflow-hidden rounded-md border bg-[#141b2b] text-left transition ${ring} ${card.exhausted ? "rotate-6" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd166]`}
      >
        <span aria-hidden="true" className="flex h-1.5 w-full">
          {aspects.map((aspect, i) => (
            <span key={`${aspect}-${i}`} className="flex-1" style={{ background: ASPECT_COLOR[aspect] ?? "#64748b" }} />
          ))}
        </span>
        <span aria-hidden="true" className="flex items-start justify-between gap-1 px-1 pt-0.5">
          <span className="line-clamp-3 text-[11px] leading-tight text-[#e8ecf4]">{card.name}</span>
          {info?.cost != null && <span className="rounded bg-[#ffd166] px-1 text-[10px] font-bold text-black">{info.cost}</span>}
        </span>
        {(card.power !== undefined || card.hp !== undefined) && (
          <span aria-hidden="true" className="mt-auto flex justify-between bg-black/60 px-1 text-[11px] font-semibold tabular-nums">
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
