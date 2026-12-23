import { AnimatePresence, motion } from "framer-motion";
import { type ReactNode, useEffect, useId, useState } from "react";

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

/** A tab on the right edge; the panel slides over the board without shrinking it. */
export function EdgeDrawer({ label, closeLabel, children }: { label: string; closeLabel: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEscape(open, () => setOpen(false));
  return (
    <>
      {!open && (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setOpen(true)}
          className="fixed right-0 top-1/2 z-30 min-w-8 -translate-y-1/2 rounded-l-md border border-r-0 border-white/20 bg-black/75 px-1.5 py-3 text-xs text-white [writing-mode:vertical-rl]"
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
