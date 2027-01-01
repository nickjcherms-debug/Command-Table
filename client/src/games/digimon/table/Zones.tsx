import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "react-i18next";

import { SeatAvatar } from "../../shared/hud/SeatAvatar";
import type { CardInfo, CardView, PermanentView, PlayerView, Seat, SeatView } from "../engine/types";
import { permanentActions } from "./actions";
import { CardFace } from "./CardFace";
import { PermanentStack } from "./PermanentStack";

export type Selection = { kind: "hand"; card: CardView } | { kind: "permanent"; permanent: PermanentView } | null;

const label = "font-['JetBrains_Mono_Variable'] text-[10px] uppercase tracking-[0.18em] text-[var(--d-5fbf8a,#5fbf8a)]";

/** A face-down pile (deck, Digi-Eggs, security) with its count. */
export function Pile({ title, count, accent = "#39ff88", compact = false }: { title: string; count: number; accent?: string; compact?: boolean }) {
  const layers = Math.min(count, 4);
  const width = compact ? (typeof window !== "undefined" && (window.innerWidth < 640 || window.innerHeight < 850) ? 34 : 44) : 56;
  return (
    <div className="flex flex-col items-center gap-1" aria-label={`${title}: ${count}`}>
      <span className={label}>{title}</span>
      <div className="relative" style={{ width: width + 6, height: Math.round((width * 88) / 63) + 6 }}>
        {count === 0 ? (
          <div style={{ width, height: Math.round((width * 88) / 63) }} className="rounded-[6px] border border-dashed border-[var(--d-1f3a2c,#1f3a2c)]" />
        ) : (
          Array.from({ length: layers }, (_, i) => (
            <div key={i} className="absolute" style={{ left: i * 2, top: i * 2 }}>
              <CardFace faceDown width={width} />
            </div>
          ))
        )}
        <motion.span
          key={count}
          initial={{ scale: 1.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          style={{ borderColor: `var(--d-badge-ink,${accent})`, color: `var(--d-badge-ink,${accent})` }}
          className="absolute -bottom-1 -right-1 rounded border bg-[var(--d-badge,#05080a)] px-1.5 font-['JetBrains_Mono_Variable'] text-xs font-bold"
        >
          {count}
        </motion.span>
      </div>
    </div>
  );
}

/** Security shown as pips (how many hits are left) plus the face-down pile. */
export function SecurityPips({ count, max = 5 }: { count: number; max?: number }) {
  const { t } = useTranslation("digimon");
  const total = Math.max(count, max);
  return (
    <div role="img" className="flex items-center gap-1" aria-label={`${t("table.security")}: ${count}`}>
      {Array.from({ length: total }, (_, i) => (
        <motion.span
          key={i}
          animate={{ opacity: i < count ? 1 : 0.18, scale: i < count ? 1 : 0.8 }}
          className="h-2.5 w-4 rounded-sm bg-[var(--d-22d3ee,#22d3ee)] shadow-[0_0_6px_rgba(34,211,238,0.7)]"
        />
      ))}
    </div>
  );
}

interface PlayerAreaProps {
  player: PlayerView;
  name: string;
  isTurn: boolean;
  view: SeatView;
  seat: Seat;
  cards: Record<string, CardInfo>;
  selection: Selection;
  onSelect: (permanent: PermanentView | null) => void;
  onInspect: (cardId: string) => void;
  onOpenTrash: () => void;
  flipped?: boolean;
  stackWidth: number;
  /** "arcana": the Memory Spine layout — piles fold into the name strip as counts. */
  variant?: "classic" | "arcana";
  /** The name, security and counts strip; the table folds it away until asked. */
  showStats?: boolean;
}

/**
 * One side of the playmat: HUD, breeding area and Digi-Egg deck on one flank,
 * the battle area in the middle, security, deck and trash on the other. The
 * opponent's side is flipped so both battle areas meet at the memory gauge.
 */
export function PlayerArea(props: PlayerAreaProps) {
  const { player, name, isTurn, view, seat, cards, selection, onSelect, onInspect, flipped = false, stackWidth, variant = "classic", showStats = true } = props;
  const { t } = useTranslation("digimon");
  const mine = player.seat === seat;
  const nameOf = (cardId?: string) => (cardId ? (cards[cardId]?.name ?? cardId) : "?");
  const topTrash = player.trash.at(-1);

  const renderStack = (permanent: PermanentView) => (
    <PermanentStack
      key={permanent.permanentId}
      permanent={permanent}
      cards={cards}
      width={stackWidth}
      selected={selection?.kind === "permanent" && selection.permanent.permanentId === permanent.permanentId}
      actionable={mine && permanentActions(view, seat, permanent, nameOf).length > 0}
      onSelect={() => {
        if (permanent.topCard.cardId) onInspect(permanent.topCard.cardId);
        if (mine) onSelect(selection?.kind === "permanent" && selection.permanent.permanentId === permanent.permanentId ? null : permanent);
      }}
      onInspect={onInspect}
    />
  );

  const hud = (
    <div data-hud-seat={player.seat} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className={`flex items-center gap-2 font-semibold ${isTurn ? "text-[var(--d-39ff88,#39ff88)]" : "text-[var(--d-b8e8cc,#b8e8cc)]"}`}>
        <span className={`h-2 w-2 rounded-full ${isTurn ? "bg-[var(--d-39ff88,#39ff88)] shadow-[0_0_8px_#39ff88]" : "bg-[var(--d-1f3a2c,#1f3a2c)]"}`} aria-hidden="true" />
        <SeatAvatar name={name} mine={mine} />
        {name}
      </span>
      <SecurityPips count={player.securityCount} />
      <span className="text-xs text-[var(--d-8fd1aa,#8fd1aa)]">
        {t("table.hand")} {player.handCount}
      </span>
    </div>
  );

  if (variant === "arcana") {
    const count = "font-['JetBrains_Mono_Variable'] text-xs uppercase tracking-wider text-[var(--d-8fd1aa,#8fd1aa)]";
    return (
      <section aria-label={name} data-hud-seat={player.seat} data-variant="arcana" className={`flex flex-1 flex-col gap-2 ${flipped ? "flex-col-reverse" : ""}`}>
        {showStats && <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className={`flex items-center gap-2 font-semibold ${isTurn ? "text-[var(--d-39ff88,#39ff88)]" : mine ? "text-[var(--d-b8ffd6,#b8ffd6)]" : "text-[var(--d-ffc7c1,#ffc7c1)]"}`}>
            <span className={`h-2 w-2 rounded-full ${isTurn ? "bg-[var(--d-39ff88,#39ff88)] shadow-[0_0_8px_#39ff88]" : "bg-[var(--d-1f3a2c,#1f3a2c)]"}`} aria-hidden="true" />
            <SeatAvatar name={name} mine={mine} />
            {name}
          </span>
          <SecurityPips count={player.securityCount} />
          {!mine && <span className={count}>{t("table.hand")} {player.handCount}</span>}
          <span className={count}>{t("table.deck")} {player.deckCount}</span>
          <span className={count}>{t("table.eggs")} {player.eggDeckCount}</span>
          <button
            type="button"
            onClick={props.onOpenTrash}
            className={`${count} min-h-9 rounded border border-[var(--d-1f3a2c,#1f3a2c)] px-2 hover:border-[var(--d-39ff88,#39ff88)]`}
            aria-label={`${t("table.trash")}: ${player.trash.length}`}
          >
            {t("table.trash")} {player.trash.length}
          </button>
        </div>}
        <div className="flex flex-1 gap-2 sm:gap-3">
          <div
            aria-label={t("table.breeding")}
            className={`flex min-h-[132px] w-[84px] shrink-0 flex-col items-center gap-1 rounded-lg border p-1 sm:w-[100px] ${
              player.breeding ? (mine ? "border-[var(--d-1f6b45,#1f6b45)] bg-[var(--d-08140e,#08140e)]" : "border-[var(--d-5a2a26,#5a2a26)] bg-[var(--d-140807,#140807)]") : `border-dashed ${mine ? "border-[var(--d-1f3a2c,#1f3a2c)]" : "border-[var(--d-3a1d1a,#3a1d1a)]"}`
            }`}
          >
            <span className={label}>{t("table.breedingShort")}</span>
            <AnimatePresence>{player.breeding ? renderStack(player.breeding) : null}</AnimatePresence>
          </div>
          <div
            aria-label={t("table.battleArea")}
            className="flex min-h-[150px] flex-1 flex-wrap content-start items-start gap-2 rounded-lg border border-[var(--d-173226,#173226)] bg-[radial-gradient(ellipse_at_center,rgba(57,255,136,0.06),transparent_70%)] p-2"
          >
            <AnimatePresence>{player.battleArea.map(renderStack)}</AnimatePresence>
            {player.battleArea.length === 0 && <span className="m-auto text-xs text-[var(--d-3f6b55,#3f6b55)]">{t("table.battleArea")}</span>}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-label={name} className={`flex flex-1 flex-col gap-2 ${flipped ? "flex-col-reverse" : ""}`}>
      {showStats && hud}
      <div className={`flex flex-1 gap-2 sm:gap-3 ${flipped ? "flex-row-reverse" : ""}`}>
        <div className="flex shrink-0 flex-col items-center gap-2">
          <div className="flex flex-col items-center gap-1" aria-label={t("table.breeding")}>
            <span className={label}>{t("table.breedingShort")}</span>
            <div className="flex min-h-[90px] min-w-[64px] items-start justify-center rounded border border-dashed border-[var(--d-1f3a2c,#1f3a2c)] p-1">
              <AnimatePresence>{player.breeding ? renderStack(player.breeding) : null}</AnimatePresence>
            </div>
          </div>
          <Pile title={t("table.eggs")} count={player.eggDeckCount} compact />
        </div>

        <div
          aria-label={t("table.battleArea")}
          className="flex min-h-[150px] flex-1 flex-wrap content-start items-start gap-2 rounded-lg border border-[var(--d-173226,#173226)] bg-[radial-gradient(ellipse_at_center,rgba(57,255,136,0.06),transparent_70%)] p-2"
        >
          <AnimatePresence>{player.battleArea.map(renderStack)}</AnimatePresence>
          {player.battleArea.length === 0 && <span className="m-auto text-xs text-[var(--d-3f6b55,#3f6b55)]">{t("table.battleArea")}</span>}
        </div>

        {/* Short laptop screens: security beside the deck, so both boards and the hand fit. */}
        <div className="flex shrink-0 flex-col items-center gap-2 [@media(min-width:1024px)_and_(max-height:800px)]:grid [@media(min-width:1024px)_and_(max-height:800px)]:grid-cols-2 [@media(min-width:1024px)_and_(max-height:800px)]:content-start">
          <Pile title={t("table.security")} count={player.securityCount} accent="#22d3ee" compact />
          <Pile title={t("table.deck")} count={player.deckCount} compact />
          <button type="button" onClick={props.onOpenTrash} className="flex flex-col items-center gap-1 [@media(min-width:1024px)_and_(max-height:800px)]:col-span-2" aria-label={`${t("table.trash")}: ${player.trash.length}`}>
            <span className={label}>{t("table.trash")}</span>
            {topTrash ? (
              <CardFace info={cards[topTrash.cardId ?? ""]} width={44} />
            ) : (
              <div className="h-[61px] w-[44px] rounded-[6px] border border-dashed border-[var(--d-1f3a2c,#1f3a2c)]" />
            )}
            <span className="font-['JetBrains_Mono_Variable'] text-[11px] text-[var(--d-8fd1aa,#8fd1aa)]">{player.trash.length}</span>
          </button>
        </div>
      </div>
    </section>
  );
}

export function MemoryGauge({ memory, label: title }: { memory: number; label: string }) {
  const { t } = useTranslation("digimon");
  const cells = Array.from({ length: 21 }, (_, i) => 10 - i);
  return (
    <div role="img" className="flex flex-col items-center gap-1" aria-label={`${title}: ${memory}`}>
      <div className="flex w-full justify-between px-0.5 font-['JetBrains_Mono_Variable'] text-[9px] uppercase tracking-widest">
        <span className="text-[var(--d-39ff88,#39ff88)]">{t("table.memoryYours")}</span>
        <span className="text-[var(--d-ff8a7f,#ff8a7f)]">{t("table.memoryTheirs")}</span>
      </div>
      <div className="relative flex gap-px sm:gap-[2px]">
        {cells.map((value) => (
          <span
            key={value}
            className={`relative flex h-7 w-[14px] items-center justify-center rounded-[2px] font-['JetBrains_Mono_Variable'] text-[9px] sm:w-6 sm:rounded-[3px] sm:text-[10px] ${
              value > 0 ? "bg-[var(--d-0c2418,#0c2418)] text-[var(--d-4fbf80,#4fbf80)]" : value < 0 ? "bg-[var(--d-26100f,#26100f)] text-[var(--d-c06c64,#c06c64)]" : "bg-[var(--d-171c1e,#171c1e)] text-[#9aa]"
            }`}
          >
            {value === memory && (
              <motion.span
                layoutId="memory-marker"
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
                className={`absolute inset-0 rounded-[3px] ${memory >= 0 ? "bg-[var(--d-39ff88,#39ff88)] shadow-[0_0_12px_#39ff88]" : "bg-[var(--d-ff6b5f,#ff6b5f)] shadow-[0_0_12px_#ff6b5f]"}`}
              />
            )}
            <span className={`relative ${value === memory ? "font-bold text-[var(--d-on,#05080a)]" : ""}`}>{Math.abs(value)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The memory line of the blue playmat: one bar across the table, between the players. `memory` is from the viewing seat (positive = yours). */
export function MemoryBar({ memory, label: title }: { memory: number; label: string }) {
  const { t } = useTranslation("digimon");
  return (
    <div role="img" aria-label={`${title}: ${memory}`} className="flex w-full items-center gap-0.5 rounded-lg bg-(--m-chip) p-1 text-xs font-bold tabular-nums text-(--m-chip-ink) lg:gap-1 lg:p-1.5 lg:text-sm">
      <span className="px-2 text-[11px] text-[#9fd2ff] max-lg:hidden">{t("table.memoryYours")}</span>
      {Array.from({ length: 21 }, (_, i) => 10 - i).map((value) => (
        <span key={value} className={`relative grid h-7 min-w-0 flex-1 place-items-center rounded lg:h-9 lg:border ${value > 0 ? "border-[#4aa8ea]" : value < 0 ? "border-[#e2675c]" : "border-transparent"}`}>
          {value === memory && (
            <motion.span layoutId="memory-bar-marker" transition={{ type: "spring", stiffness: 380, damping: 30 }} className={`absolute inset-0 rounded ${memory >= 0 ? "bg-[#4db5ff] shadow-[0_0_12px_#4db5ff]" : "bg-[#ff8a7f] shadow-[0_0_12px_#ff8a7f]"}`} />
          )}
          <span className={`relative ${value === memory ? "text-(--m-ink)" : ""}`}>{Math.abs(value)}</span>
        </span>
      ))}
      <span className="px-2 text-[11px] text-[#ffb3ab] max-lg:hidden">{t("table.memoryTheirs")}</span>
    </div>
  );
}

/**
 * The Memory Spine: the shared memory gauge stood on end between the board and
 * the side panel. The opponent's side is on top, yours at the bottom, so the
 * marker sits nearer whichever player holds the memory. `memory` is from the
 * viewing seat (positive = yours), as `memoryFor` gives it.
 */
export function MemorySpine({ memory, label: title }: { memory: number; label: string }) {
  const { t } = useTranslation("digimon");
  const cells = Array.from({ length: 21 }, (_, i) => i - 10);
  return (
    <div
      data-testid="memory-spine"
      aria-label={`${title}: ${memory}`}
      className="flex h-full flex-col items-center gap-[2px] rounded-lg border border-[#1f3a2c] bg-[#071009]/95 px-1.5 py-2"
    >
      <span className="pb-1 font-['JetBrains_Mono_Variable'] text-[9px] uppercase tracking-widest text-[#ff8a7f]">{t("table.memoryTheirs")}</span>
      {cells.map((value) => (
        <span
          key={value}
          className={`relative flex min-h-5 w-10 flex-1 items-center justify-center rounded-[3px] font-['JetBrains_Mono_Variable'] text-[11px] ${
            value > 0 ? "bg-[#0c2418] text-[#4fbf80]" : value < 0 ? "bg-[#26100f] text-[#c06c64]" : "bg-[#171c1e] text-[#9aa]"
          }`}
        >
          {value === memory && (
            <motion.span
              layoutId="memory-spine-marker"
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className={`absolute inset-0 rounded-[3px] ${memory >= 0 ? "bg-[#39ff88] shadow-[0_0_14px_#39ff88]" : "bg-[#ff6b5f] shadow-[0_0_14px_#ff6b5f]"}`}
            />
          )}
          <span className={`relative ${value === memory ? "font-bold text-[#05080a]" : ""}`}>{Math.abs(value)}</span>
        </span>
      ))}
      <span className="pt-1 font-['JetBrains_Mono_Variable'] text-[9px] uppercase tracking-widest text-[#39ff88]">{t("table.memoryYours")}</span>
    </div>
  );
}

export function TrashViewer({ title, cards: trash, info, onClose, onInspect }: { title: string; cards: CardView[]; info: Record<string, CardInfo>; onClose: () => void; onInspect: (cardId: string) => void }) {
  const { t } = useTranslation("digimon");
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 p-3 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-label={title} onClick={(event) => event.stopPropagation()} className="max-h-[80vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-[var(--d-39ff88,#39ff88)] bg-[var(--d-06110c,#06110c)] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-[var(--d-39ff88,#39ff88)]">{title}</h2>
          <button type="button" className="min-h-9 px-2 text-sm underline" onClick={onClose}>{t("table.close")}</button>
        </div>
        {trash.length === 0 ? (
          <p className="text-sm text-[var(--d-8fd1aa,#8fd1aa)]">{t("table.empty")}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {[...trash].reverse().map((card) => (
              <button key={card.instanceId} type="button" onClick={() => card.cardId && onInspect(card.cardId)}>
                <CardFace info={info[card.cardId ?? ""]} width={72} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
