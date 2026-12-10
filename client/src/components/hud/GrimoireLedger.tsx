import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { usePlayerDesignations } from "../../hooks/usePlayerDesignations.ts";
import { useGameStore } from "../../stores/gameStore.ts";
import type { PlayerId } from "../../adapter/types.ts";
import { CommanderDamage } from "../board/CommanderDamage.tsx";
import { ManaPoolSummary } from "./ManaPoolSummary.tsx";

/**
 * The grimoire ledger: one panel listing every per-player tracker the engine
 * publishes, grouped into Vitals, Resources, Status, This turn and Zones. Shown
 * beside the player HUD when the "Grimoire" HUD style is chosen in settings;
 * the "Classic" style never mounts it.
 *
 * Display only. Every value is read straight from engine state (player fields,
 * `derived`, designations) and formatted; zone sizes are the lengths of the
 * engine's own zone lists, as the hand and graveyard badges already show them.
 */
interface GrimoireLedgerProps {
  playerId: PlayerId;
  /** Start collapsed (phones and short screens), leaving only the toggle. */
  defaultOpen?: boolean;
}

interface Row {
  key: string;
  label: string;
  value: ReactNode;
  /** A zero / inactive value: drawn dimmer so live trackers stand out. */
  idle?: boolean;
}

function Section({ title, rows, children }: { title: string; rows: Row[]; children?: ReactNode }) {
  return (
    <section className="flex min-w-[132px] flex-1 basis-[132px] flex-col gap-1">
      <h3 className="border-b border-ember/25 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-ember">
        {title}
      </h3>
      {children}
      <dl className="flex flex-col gap-0.5">
        {rows.map((row) => (
          <div key={row.key} className="flex items-baseline justify-between gap-3 text-[12px] leading-snug">
            <dt className={row.idle ? "text-fg-faint" : "text-fg-muted"}>{row.label}</dt>
            <dd className={`text-right font-semibold tabular-nums ${row.idle ? "text-fg-faint" : "text-ember-text"}`}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function GrimoireLedger({ playerId, defaultOpen = true }: GrimoireLedgerProps) {
  const { t } = useTranslation("game");
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const player = useGameStore((s) => s.gameState?.players[playerId]);
  const stormCount = useGameStore((s) => s.gameState?.derived?.storm_count ?? 0);
  const dayNight = useGameStore((s) => s.gameState?.day_night ?? null);
  const designations = usePlayerDesignations(playerId);

  if (!player) return null;

  const counters = player.player_counters ?? {};
  const yesNo = (on: boolean) => (on ? t("ledger.yes") : t("ledger.no"));
  const count = (key: string, label: string, value: number): Row => ({ key, label, value, idle: value === 0 });
  const flag = (key: string, label: string, on: boolean): Row => ({ key, label, value: yesNo(on), idle: !on });

  const vitals: Row[] = [
    { key: "life", label: t("ledger.life"), value: player.life },
    count("poison", t("ledger.poison"), player.poison_counters),
  ];
  const resources: Row[] = [
    count("energy", t("ledger.energy"), designations.energy),
    count("experience", t("ledger.experience"), counters.Experience ?? 0),
    count("rad", t("ledger.rad"), counters.Rad ?? 0),
    count("tickets", t("ledger.tickets"), counters.Ticket ?? 0),
    count("speed", t("ledger.speed"), player.speed ?? 0),
  ];
  const status: Row[] = [
    flag("monarch", t("ledger.monarch"), designations.isMonarch),
    flag("initiative", t("ledger.initiative"), designations.hasInitiative),
    flag("cityBlessing", t("ledger.cityBlessing"), designations.hasCityBlessing),
    {
      key: "ring",
      label: t("ledger.ring"),
      value: designations.ringLevel > 0 ? t("ledger.ringLevel", { level: designations.ringLevel }) : t("ledger.none"),
      idle: designations.ringLevel === 0,
    },
    {
      key: "dungeon",
      label: t("ledger.dungeon"),
      value: designations.dungeonRoom
        ? `${designations.dungeonRoom.dungeon_name} · ${designations.dungeonRoom.room.name}`
        : t("ledger.none"),
      idle: !designations.dungeonRoom,
    },
    {
      key: "companion",
      label: t("ledger.companion"),
      value: player.companion
        ? player.companion.used ? t("ledger.companionUsed") : t("ledger.companionAvailable")
        : t("ledger.none"),
      idle: !player.companion,
    },
    {
      key: "dayNight",
      label: t("ledger.dayNight"),
      value: dayNight === "Day" ? t("ledger.day") : dayNight === "Night" ? t("ledger.night") : t("ledger.none"),
      idle: dayNight === null,
    },
  ];
  const thisTurn: Row[] = [
    count("landsPlayed", t("ledger.landsPlayed"), player.lands_played_this_turn),
    count("cardsDrawn", t("ledger.cardsDrawn"), player.cards_drawn_this_turn ?? 0),
    count("storm", t("ledger.storm"), stormCount),
    count("lifeGained", t("ledger.lifeGained"), player.life_gained_this_turn ?? 0),
    count("lifeLost", t("ledger.lifeLost"), player.life_lost_this_turn ?? 0),
    count("crimes", t("ledger.crimes"), player.crimes_committed_this_turn ?? 0),
    flag("descended", t("ledger.descended"), player.descended_this_turn ?? false),
  ];
  const zones: Row[] = [
    { key: "library", label: t("ledger.library"), value: player.library.length },
    { key: "hand", label: t("ledger.hand"), value: player.hand.length },
    { key: "graveyard", label: t("ledger.graveyard"), value: player.graveyard.length },
  ];

  return (
    <div data-grimoire-ledger={playerId} className="pointer-events-auto flex flex-col items-start gap-1">
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label={t("ledger.title")}
          className="flex max-h-[min(52vh,380px)] w-[min(94vw,880px)] flex-wrap gap-x-4 gap-y-3 overflow-y-auto rounded-[14px] border border-ember/45 bg-[rgba(27,18,41,0.96)] px-4 py-3 shadow-[0_14px_36px_rgba(0,0,0,0.45)] backdrop-blur-md"
        >
          <Section title={t("ledger.vitals")} rows={vitals}>
            <div className="mb-1" title={t("ledger.commanderDamage")}>
              <CommanderDamage playerId={playerId} compact />
            </div>
          </Section>
          <Section title={t("ledger.resources")} rows={resources}>
            <div className="mb-1">
              <ManaPoolSummary playerId={playerId} size="sm" />
            </div>
          </Section>
          <Section title={t("ledger.status")} rows={status} />
          <Section title={t("ledger.thisTurn")} rows={thisTurn} />
          <Section title={t("ledger.zones")} rows={zones} />
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className="flex min-h-9 items-center gap-2 rounded-full border border-ember/50 bg-[rgba(27,18,41,0.94)] px-3 text-[11px] font-bold uppercase tracking-[0.14em] text-ember-text shadow-[0_6px_18px_rgba(0,0,0,0.35)] transition-colors hover:border-ember focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/70"
      >
        <img src="/icons/sections/whats-new.png" alt="" aria-hidden="true" className="h-5 w-5" />
        {open ? t("ledger.hide") : t("ledger.show")}
      </button>
    </div>
  );
}
