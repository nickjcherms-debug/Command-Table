import { useState } from "react";
import { useTranslation } from "react-i18next";

import { CardBack } from "../../shared/table/tableKit";
import type { CardInfo, CardView } from "../engine/types";

/**
 * One card on the One Piece table: its art when the card database has an image,
 * otherwise its name. Rested cards lie on their side. Display only; power, cost
 * and DON!! are the engine's current values.
 */
export function OnePieceCard({ card, info, actionable = false, target = false, selected = false, onSelect, className = "w-(--m-card)" }: {
  card: CardView;
  info: CardInfo | undefined;
  actionable?: boolean;
  /** The selected card can attack this one. */
  target?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  className?: string;
}) {
  const { t } = useTranslation("onepiece");
  // An image that fails to load (offline, blocked host) falls back to the name.
  const [failedImage, setFailedImage] = useState<string | null>(null);
  if (!card.id || !card.cardId) return <CardBack className={className} label={t("match.card.faceDown")} />;

  const name = info?.name ?? card.cardId;
  const label = [
    name,
    card.rested ? t("match.card.rested") : null,
    card.power !== null ? t("match.card.power", { n: card.power }) : null,
    card.attachedDon > 0 ? t("match.card.don", { n: card.attachedDon }) : null,
    target ? t("match.card.target") : actionable ? t("match.card.canAct") : null,
  ].filter(Boolean).join(", ");
  const ring = target
    ? "ring-3 ring-[#ff5a3c]"
    : selected
      ? "ring-3 ring-(--m-accent)"
      : actionable
        ? "shadow-[0_0_14px_var(--m-accent)] ring-2 ring-(--m-accent)/80"
        : "shadow-md";
  const badge = "absolute rounded bg-(--m-chip) px-1 text-[11px] font-bold leading-4 tabular-nums text-(--m-chip-ink)";
  const box = `${className} relative block aspect-[5/7] shrink-0 rounded-md bg-[#f4e3bf] text-left transition-transform motion-reduce:transition-none ${ring} ${card.rested ? "scale-[.78] rotate-90 xl:mx-[calc(var(--m-card)*.2)] xl:scale-100" : ""}`;
  const face = (
    <>
      {info?.image && failedImage !== info.image ? (
        <img src={info.image} alt="" loading="lazy" onError={() => setFailedImage(info.image)} className="h-full w-full rounded-md object-cover" />
      ) : (
        <span className="block h-full overflow-hidden rounded-md border-2 border-[#24506a] p-1 pt-5 text-[11px] font-semibold leading-tight text-[#14222c]">{name}</span>
      )}
      {card.cost !== null && <span aria-hidden="true" className={`${badge} left-0.5 top-0.5`}>{card.cost}</span>}
      {card.power !== null && <span aria-hidden="true" className={`${badge} bottom-0.5 right-0.5`}>{card.power}</span>}
      {card.attachedDon > 0 && <span aria-hidden="true" className="absolute bottom-0.5 left-0.5 rounded bg-(--m-accent) px-1 text-[11px] font-bold leading-4 text-(--m-on-accent)">+{card.attachedDon}</span>}
    </>
  );
  // A card inside another control is a picture, not a second button.
  return onSelect ? (
    <button type="button" onClick={onSelect} aria-pressed={selected} aria-label={label} data-card-id={card.id} data-lens-name={name} data-lens-text={info?.text} aria-description={info?.text || undefined} className={`${box} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}>{face}</button>
  ) : (
    <span role="img" aria-label={label} data-card-id={card.id} data-lens-name={name} data-lens-text={info?.text} aria-description={info?.text || undefined} className={box}>{face}</span>
  );
}
