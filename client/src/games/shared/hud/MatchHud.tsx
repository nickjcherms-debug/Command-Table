import { AnimatePresence, motion } from "framer-motion";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { PreferencesModal } from "../../../components/settings/PreferencesModal";
import { useImmersiveMatch } from "./hudStore";

function useEscape(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);
}

/** A corner pill that opens the table controls. `attention` rings it when the player has something to do. */
export function HudDock({ label, summary, attention = false, children }: { label: string; summary: ReactNode; attention?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  useEscape(open, () => setOpen(false));
  return (
    <div data-hud className="fixed right-2 top-2 z-40 flex max-w-[calc(100vw-1rem)] flex-col items-end gap-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className={`flex min-h-10 items-center gap-2 rounded-full border bg-black/75 px-3 text-xs text-white backdrop-blur ${
          attention ? "border-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.6)]" : "border-white/20"
        }`}
      >
        <span className="sr-only">{label}: </span>
        {summary}
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div id={id} role="region" aria-label={label} className="max-h-[80vh] w-[min(36rem,calc(100vw-1rem))] overflow-y-auto rounded-lg border border-white/20 bg-black/85 p-3 text-white backdrop-blur">
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * A tab on the right edge; the panel slides over the board without shrinking it.
 * `phoneTab="top"` moves the tab level with the menu button on narrow screens,
 * for boards that fill the width.
 */
export function EdgeDrawer({ label, closeLabel, phoneTab = "side", children }: { label: string; closeLabel: string; phoneTab?: "side" | "top"; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEscape(open, () => setOpen(false));
  return (
    <>
      {!open && (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setOpen(true)}
          className={`fixed right-0 z-30 min-w-8 rounded-l-md border border-r-0 border-white/20 bg-black/75 text-xs text-white ${
            phoneTab === "top"
              ? "top-2 min-h-11 px-3 lg:top-1/2 lg:-translate-y-1/2 lg:px-1.5 lg:py-3 lg:[writing-mode:vertical-rl]"
              : "top-1/2 -translate-y-1/2 px-1.5 py-3 [writing-mode:vertical-rl]"
          }`}
        >
          {label}
        </button>
      )}
      <AnimatePresence>
        {open && (
          <motion.aside
            data-hud
            aria-label={label}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", duration: 0.2 }}
            className="fixed inset-y-0 right-0 z-40 flex w-[min(22rem,85vw)] flex-col gap-2 border-l border-white/20 bg-black/90 p-3 text-white backdrop-blur"
          >
            <button type="button" onClick={() => setOpen(false)} className="min-h-9 self-end px-2 text-xs underline">
              {closeLabel}
            </button>
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}

/** The hand, tucked to a peek at the bottom edge; it rises on hover, focus, or while `open`. */
export function TuckedHand({ label, open, children }: { label: string; open: boolean; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      data-open={open}
      className={`fixed inset-x-0 bottom-0 z-20 overflow-x-auto px-2 pb-2 pt-5 transition-transform duration-200 hover:translate-y-0 focus-within:translate-y-0 motion-reduce:transition-none ${
        open ? "translate-y-0" : "translate-y-[55%]"
      }`}
    >
      {children}
    </section>
  );
}

/**
 * The hovering top-left game menu, like Magic's: this game's own options, the
 * full Settings window, Concede (asks once more) and Main menu. Opening a match
 * with it also hides the site header (see useImmersiveMatch).
 */
export function GameHudMenu({ options, onConcede, onMainMenu }: { options?: ReactNode; onConcede?: () => void; onMainMenu: () => void }) {
  const { t } = useTranslation("game");
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const id = useId();
  useImmersiveMatch();
  const close = () => {
    setOpen(false);
    setConfirming(false);
  };
  useEscape(open, close);
  const item = "flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60";
  return (
    <>
      <div className="fixed left-2 top-2 z-40 flex flex-col items-start gap-1">
        <button
          ref={launcher}
          type="button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={t("hudMenu.menu")}
          onClick={() => (open ? close() : setOpen(true))}
          className="grid h-11 w-11 place-items-center rounded-full border border-white/25 bg-black/75 text-white shadow-lg backdrop-blur hover:border-white/50"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        {open && (
          <div id={id} role="region" aria-label={t("hudMenu.menu")} className="flex w-64 flex-col gap-1 rounded-xl border border-white/20 bg-black/90 p-2 text-white shadow-2xl backdrop-blur">
            {options && (
              <>
                <p className="px-3 pt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">{t("hudMenu.gameSettings")}</p>
                <div className="flex flex-col gap-1 px-1 pb-1 [&>button]:min-h-11 [&>button]:w-full [&>button]:rounded-lg [&>button]:px-2 [&>button]:text-left [&>button]:text-sm">{options}</div>
              </>
            )}
            <button type="button" className={item} onClick={() => { close(); setSettingsOpen(true); }}>
              {t("hudMenu.allSettings")}
            </button>
            {onConcede && (
              <button
                type="button"
                className={`${item} ${confirming ? "bg-red-800 hover:bg-red-700" : "text-red-200"}`}
                onClick={() => (confirming ? (close(), onConcede()) : setConfirming(true))}
              >
                {confirming ? t("hudMenu.confirmConcede") : t("hudMenu.concede")}
              </button>
            )}
            <button type="button" className={item} onClick={() => { close(); onMainMenu(); }}>
              {t("hudMenu.mainMenu")}
            </button>
          </div>
        )}
      </div>
      {settingsOpen && <PreferencesModal onClose={() => setSettingsOpen(false)} returnFocusRef={launcher} />}
    </>
  );
}
