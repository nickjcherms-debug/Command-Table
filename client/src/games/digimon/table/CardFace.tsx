import { useEffect, useState } from "react";

import { useTranslation } from "react-i18next";
import { colorHex } from "./colors";

import type { CardInfo } from "../engine/types";

interface CardFaceProps {
  info?: CardInfo;
  faceDown?: boolean;
  suspended?: boolean;
  width?: number;
  highlighted?: boolean;
}

/**
 * A card at a given width (height follows the 63:88 card ratio). Tries each image
 * URL in turn and falls back to a drawn frame with the card's key numbers.
 */
export function CardFace({ info, faceDown = false, suspended = false, width = 84, highlighted = false }: CardFaceProps) {
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setAttempt(0);
  }, [info?.cardId]);
  const { t } = useTranslation("digimon");
  const rules = faceDown || !info ? undefined : [
    info.effectText,
    info.inheritedEffectText && `${t("table.inherited")}: ${info.inheritedEffectText}`,
    info.securityEffectText && `${t("table.securityEffect")}: ${info.securityEffectText}`,
  ].filter(Boolean).join("\n");
  const height = Math.round((width * 88) / 63);
  const urls = info?.imageUrls ?? [];
  const url = faceDown ? undefined : urls[attempt];
  const ring = highlighted ? "0 0 0 2px var(--d-39ff88,#39ff88), 0 0 14px var(--d-39ff88,rgba(57,255,136,0.55))" : "0 1px 3px rgba(0,0,0,0.6)";

  return (
    <div
      style={{ width: suspended ? height : width, height: suspended ? width : height }}
      className="flex shrink-0 items-center justify-center"
    >
    <div
      style={{ width, height, boxShadow: ring, transform: suspended ? "rotate(90deg)" : undefined }}
      className="relative shrink-0 overflow-hidden rounded-[6px] bg-[#0d1512] transition-transform duration-200"
      data-lens-name={faceDown ? undefined : info?.name}
      data-lens-text={rules}
      aria-description={rules || undefined}
    >
      {faceDown ? (
        <div className="flex h-full w-full items-center justify-center border border-[var(--d-back-edge,#1f3a2c)] [background:var(--d-back,radial-gradient(circle,#123222,#05080a))]">
          <span className="font-['JetBrains_Mono_Variable'] text-[10px] tracking-widest text-[var(--d-back-ink,#39ff88)]/70">DIGI</span>
        </div>
      ) : url ? (
        <img
          src={url}
          alt={info?.name ?? ""}
          loading="lazy"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setAttempt((current) => current + 1)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          style={{ borderColor: colorHex(info?.colors[0]) }}
          className="flex h-full w-full flex-col justify-between border-2 p-1 text-[#d9ffe9]"
        >
          <div className="flex items-start justify-between text-[10px] leading-tight">
            <span>{info?.level ? `Lv.${info.level}` : (info?.kinds[0] ?? "")}</span>
            {info?.playCost !== null && info?.playCost !== undefined && <span className="font-bold">{info.playCost}</span>}
          </div>
          <div className="text-center text-[11px] font-semibold leading-tight">{info?.name ?? "?"}</div>
          <div className="text-right text-[10px]">{info?.dp ? `${info.dp}` : ""}</div>
        </div>
      )}
    </div>
    </div>
  );
}
