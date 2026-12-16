import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { BuilderCard, BuilderTheme } from "./types";

/** A card face for the builder: its art when there is an image, else its name. */
export function BuilderCardTile({
  card,
  theme,
  width = 120,
  count,
  onOpen,
  label,
}: {
  card: BuilderCard;
  theme: BuilderTheme;
  width?: number;
  count?: number;
  onOpen?: () => void;
  /** Accessible name; defaults to the card's name (and count). */
  label?: string;
}) {
  const { t } = useTranslation("builder");
  // An image that fails to load (offline, blocked host) falls back to the name.
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = card.image && failed !== card.image;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label ?? (count ? `${count} × ${card.name}` : card.name)}
      title={card.name}
      className="relative block shrink-0 overflow-hidden rounded-md border text-left focus-visible:outline-none focus-visible:ring-2"
      style={{ width, aspectRatio: "5 / 7", borderColor: theme.border, background: theme.panel, color: theme.text }}
    >
      {showImage ? (
        <img src={card.image!} alt="" loading="lazy" onError={() => setFailed(card.image)} className="h-full w-full object-cover" />
      ) : (
        <span className={`absolute inset-x-0 top-0 p-1.5 text-[11px] leading-tight ${card.mark ? "pl-5" : ""}`}>{card.name}</span>
      )}
      {card.mark && (
        <span aria-hidden="true" className="absolute left-1 top-1 h-3 w-3 rounded-full border border-black/40" style={{ background: card.mark.color }} />
      )}
      {count !== undefined && count > 0 && (
        <span className="absolute right-1 top-1 rounded px-1.5 text-xs font-bold tabular-nums" style={{ background: theme.accent, color: theme.onAccent }}>
          ×{count}
        </span>
      )}
      {!card.playable && (
        <span className="absolute inset-x-0 bottom-0 bg-black/75 px-1 text-center text-[10px] text-amber-200">{t("card.noRules")}</span>
      )}
    </button>
  );
}
