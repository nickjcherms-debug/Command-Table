import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, CardView } from "../engine/types";
import { CardFace } from "./CardFace";

/** The opening hand during the mulligan: tap the cards to put back, then confirm. */
export function OpeningHand({ cards, cardsInfo, onInspect, onConfirm }: {
  cards: CardView[];
  cardsInfo: Record<string, CardInfo>;
  /** Shows the tapped card's text beside the table. */
  onInspect: (id: string) => void;
  onConfirm: (cardIds: string[]) => void;
}) {
  const { t } = useTranslation("lorcana");
  const [picked, setPicked] = useState<string[]>([]);
  // On a phone the hand sits below the board, and a tapped card's text opens above it:
  // keep the hand on screen, before paint, so cards never move under the finger.
  const section = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    section.current?.scrollIntoView?.({ block: "end" });
  }, [picked]);
  const toggle = (id: string) => {
    onInspect(id);
    setPicked((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]));
  };
  return (
    <section ref={section} aria-label={t("zone.yourHand")} className="flex scroll-mb-3 flex-col gap-2">
      <p className="text-sm">{t("mulligan.help")}</p>
      <div className="flex flex-wrap gap-2 px-1 py-2">
        {cards.map((card) => {
          const isPicked = picked.includes(card.id);
          return (
            <span key={card.id} className={isPicked ? "translate-y-2 opacity-55" : ""}>
              <CardFace card={card} info={card.definitionId ? cardsInfo[card.definitionId] : undefined} actionable selected={isPicked} onSelect={() => toggle(card.id)} />
            </span>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => onConfirm(picked)}
        className="min-h-12 rounded-lg bg-[#e8c46a] px-4 font-semibold text-[#0d173a] hover:bg-[#f3d993]"
      >
        {picked.length === 0 ? t("action.keepHand") : t("mulligan.confirm", { n: picked.length })}
      </button>
    </section>
  );
}
