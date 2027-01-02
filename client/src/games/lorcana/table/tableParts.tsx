import { useTranslation } from "react-i18next";

import { SeatAvatar } from "../../shared/hud/SeatAvatar";
import type { CardInfo, CardView, PlayerView } from "../engine/types";
import { CardFace } from "./CardFace";

/** Components both Lorcana table layouts share. */
/** The original layout's player plate. */
export function PlayerHud({ player, name, mine, active, deciding }: { player: PlayerView; name: string; mine: boolean; active: boolean; deciding: boolean }) {
  const { t } = useTranslation("lorcana");
  const filled = Math.min(player.lore, player.loreToWin);
  return (
    <div
      data-testid={`hud-${player.seat}`}
      data-hud-seat={player.seat}
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-2 ${active ? "border-[#e8c46a]" : "border-[#e8c46a]/25"} bg-[#0d173a]/90`}
    >
      <SeatAvatar name={name} mine={mine} />
      <span className="font-['Cormorant_Garamond'] text-lg font-semibold italic text-[#f3d993]">
        {name}
        {deciding && <span className="ml-2 align-middle text-xs not-italic text-[#f4ecd6]/80">{t("hud.deciding")}</span>}
      </span>
      <span className="flex items-center gap-2" aria-label={t("hud.loreLabel", { lore: player.lore, goal: player.loreToWin })}>
        <span className="text-2xl font-bold tabular-nums text-[#f3d993]">{player.lore}</span>
        <span aria-hidden="true" className="hidden gap-0.5 sm:flex">
          {Array.from({ length: player.loreToWin }, (_, i) => (
            <span key={i} className={`h-3 w-2 rotate-45 ${i < filled ? "bg-[#e8c46a]" : "bg-[#e8c46a]/15"}`} />
          ))}
        </span>
      </span>
      <span className="text-sm" aria-label={t("hud.inkLabel", { available: player.inkAvailable, total: player.inkTotal })}>
        <span aria-hidden="true">◆ </span>
        {t("hud.ink", { available: player.inkAvailable, total: player.inkTotal })}
      </span>
      <span className="text-sm text-[#f4ecd6]/80">{t("hud.hand", { n: player.handCount })}</span>
      <span className="text-sm text-[#f4ecd6]/80">{t("hud.deck", { n: player.deckCount })}</span>
      <span className="text-sm text-[#f4ecd6]/80">{t("hud.discard", { n: player.discard.length })}</span>
    </div>
  );
}

export function Row({ cards, cardsInfo, actionableIds, pickedIds, onSelect, label, size }: {
  cards: CardView[];
  cardsInfo: Record<string, CardInfo>;
  actionableIds: ReadonlySet<string>;
  /** The selected card, or the cards picked for what an effect asks. */
  pickedIds: string[];
  onSelect: (id: string) => void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <section aria-label={label} className="flex min-h-[132px] items-center gap-2 overflow-x-auto px-1 py-2">
      {cards.length === 0 && <span className="text-xs text-[#f4ecd6]/40">{label}</span>}
      {cards.map((card) => (
        <CardFace
          key={card.id}
          card={card}
          info={card.definitionId ? cardsInfo[card.definitionId] : undefined}
          actionable={actionableIds.has(card.id)}
          selected={pickedIds.includes(card.id)}
          onSelect={() => onSelect(card.id)}
          size={size}
        />
      ))}
    </section>
  );
}

