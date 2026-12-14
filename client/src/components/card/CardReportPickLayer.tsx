import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { usePlayerId } from "../../hooks/usePlayerId.ts";
import { useGameStore } from "../../stores/gameStore.ts";
import { useUiStore } from "../../stores/uiStore.ts";
import { reportableObjectAt } from "./cardReportTarget.ts";

/** Pointer and mouse events a card acts on (select, drag to cast, preview).
 *  Pick mode swallows them all, so picking a card never plays it. */
const SWALLOWED_EVENTS = ["pointerdown", "pointerup", "mousedown", "mouseup", "contextmenu"] as const;

/**
 * Pick-a-card mode, started from the HUD report flag: a banner at the top,
 * every reportable card outlined (the `data-card-report-picking` rule in
 * index.css), and the next click on a card opens the report dialog for that
 * card instead of acting on it. Escape, Cancel or the flag again ends it.
 *
 * Display and routing only: which cards are reportable is the engine's
 * visibility flag, read through {@link reportableObjectAt}.
 */
export function CardReportPickLayer() {
  const { t } = useTranslation("game");
  const picking = useUiStore((s) => s.cardReportPicking);
  const cancel = useUiStore((s) => s.cancelCardReportPick);
  const openDialog = useUiStore((s) => s.openCardReportDialog);
  const viewerId = usePlayerId();
  const bannerRef = useRef<HTMLDivElement>(null);

  // A pick mode left on must not outlive the game page.
  useEffect(() => () => cancel(), [cancel]);

  useEffect(() => {
    if (!picking) return;
    document.body.dataset.cardReportPicking = "";

    // Clicks on the banner, and on the flag (which ends pick mode), keep
    // their normal behavior; everything else belongs to the pick.
    const isOwnControl = (target: EventTarget | null) =>
      target instanceof Node &&
      (bannerRef.current?.contains(target) === true ||
        (target instanceof Element && target.closest("[data-card-report-flag]") != null));

    const swallow = (event: Event) => {
      if (isOwnControl(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };

    const onClick = (event: MouseEvent) => {
      if (isOwnControl(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      const id = reportableObjectAt(event.target, useGameStore.getState().gameState, viewerId);
      if (id != null) openDialog(id);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };

    // Capture on window runs before React's root listeners, so a swallowed
    // event never reaches a card's own handlers.
    for (const type of SWALLOWED_EVENTS) window.addEventListener(type, swallow, true);
    window.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      delete document.body.dataset.cardReportPicking;
      for (const type of SWALLOWED_EVENTS) window.removeEventListener(type, swallow, true);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [picking, cancel, openDialog, viewerId]);

  if (!picking) return null;

  return (
    <div
      ref={bannerRef}
      role="status"
      className="fixed left-1/2 z-[120] flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-[22px] border border-ember/80 bg-[#140d20]/95 py-2 pl-5 pr-2 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md"
      style={{ top: "calc(env(safe-area-inset-top) + 0.75rem)" }}
    >
      <span className="text-[15px] font-semibold text-ember-text">{t("cardReport.pick.prompt")}</span>
      <span className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => openDialog(null)}
          className="min-h-9 rounded-full px-3 text-sm font-medium text-ember-soft underline-offset-4 transition-colors hover:text-ember-text hover:underline"
        >
          {t("cardReport.pick.list")}
        </button>
        <button
          type="button"
          onClick={cancel}
          className="min-h-9 rounded-full border border-white/15 px-4 text-sm font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white"
        >
          {t("cardReport.cancel")}
        </button>
      </span>
    </div>
  );
}
