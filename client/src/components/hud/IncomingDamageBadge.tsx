import { useTranslation } from "react-i18next";

import type { PlayerId } from "../../adapter/types.ts";
import { useGameStore } from "../../stores/gameStore.ts";

/** The combat damage heading for this player, as the engine projects it from the
 *  current attackers and blocks. Hidden when the engine publishes no total. */
export function IncomingDamageBadge({ playerId }: { playerId: PlayerId }) {
  const { t } = useTranslation("game");
  const damage = useGameStore((s) => s.gameState?.derived?.incoming_combat_damage?.[playerId]);
  if (damage === undefined) return null;
  const label = t("combat.incomingDamage", { damage });
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-testid="incoming-damage"
      className={`pointer-events-none absolute -left-3 -top-3.5 z-40 flex h-5 min-w-5 items-center justify-center rounded-full border px-1.5 text-[11px] font-black tabular-nums leading-none text-white shadow-[0_1px_4px_rgba(0,0,0,0.75)] ${damage > 0 ? "border-red-200/70 bg-red-700" : "border-white/30 bg-slate-700"}`}
    >
      {damage > 0 ? `−${damage}` : damage}
    </span>
  );
}
