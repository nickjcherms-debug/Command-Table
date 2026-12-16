import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { BuilderTheme } from "../deckbuilder/types";

/**
 * The table's beginner help: one hint line about the current moment, a "?"
 * button that turns on explain mode (the next click on anything marked with
 * `data-explain` explains it instead of using it), and a switch for hints.
 * Wrap the table in it; the table itself stays unchanged otherwise.
 */
export function HintLayer({
  theme,
  hint,
  showHints,
  onToggleHints,
  explain,
  children,
}: {
  theme: BuilderTheme;
  /** The hint for this moment, or null. */
  hint: string | null;
  showHints: boolean;
  onToggleHints: (on: boolean) => void;
  /** The explanation for a `data-explain` key, or null for keys without one. */
  explain: (key: string) => string | null;
  children: ReactNode;
}) {
  const { t } = useTranslation("tutorial");
  const [explaining, setExplaining] = useState(false);
  const [popover, setPopover] = useState<{ text: string; top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!explaining && !popover) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExplaining(false);
        setPopover(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [explaining, popover]);

  return (
    <div ref={rootRef} className="relative">
      <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-2 px-2 pt-2 sm:px-4">
        <button
          type="button"
          aria-pressed={explaining}
          onClick={() => {
            setExplaining((on) => !on);
            setPopover(null);
          }}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-full border text-lg font-bold"
          style={explaining ? { background: theme.accent, color: theme.onAccent, borderColor: theme.accent } : { borderColor: theme.accent, color: theme.accent }}
          title={t("explainButton")}
          aria-label={t("explainButton")}
        >
          ?
        </button>
        {explaining ? (
          <p role="status" className="flex-1 text-sm" style={{ color: theme.accent }}>{t("explainOn")}</p>
        ) : showHints && hint ? (
          <p role="note" className="flex-1 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: theme.border, background: theme.panel, color: theme.text }}>
            <span className="mr-1 font-semibold" style={{ color: theme.accent }}>{t("hintLabel")}</span>
            {hint}
          </p>
        ) : (
          <span className="flex-1" />
        )}
        <label className="flex min-h-11 items-center gap-2 text-xs" style={{ color: theme.muted }}>
          <input type="checkbox" checked={showHints} onChange={(event) => onToggleHints(event.target.checked)} className="h-5 w-5" style={{ accentColor: theme.accent }} />
          {t("showHints")}
        </label>
      </div>
      <div
        onClickCapture={(event) => {
          if (!explaining) return;
          const element = (event.target as HTMLElement).closest<HTMLElement>("[data-explain]");
          event.preventDefault();
          event.stopPropagation();
          if (!element) {
            setPopover(null);
            return;
          }
          const text = explain(element.dataset.explain!) ?? t("noExplanation");
          const box = element.getBoundingClientRect();
          const root = rootRef.current!.getBoundingClientRect();
          setPopover({ text, top: box.bottom - root.top + 6, left: Math.min(Math.max(8, box.left - root.left), root.width - 300) });
        }}
        className={explaining ? "cursor-help" : undefined}
      >
        {children}
      </div>
      {popover && (
        <div role="tooltip" className="absolute z-40 w-[min(290px,calc(100vw-24px))] rounded-lg border p-3 text-sm shadow-xl" style={{ top: popover.top, left: popover.left, background: theme.panel, borderColor: theme.accent, color: theme.text }}>
          <p>{popover.text}</p>
          <button type="button" onClick={() => setPopover(null)} className="mt-2 min-h-11 text-xs underline" style={{ color: theme.muted }}>
            {t("close")}
          </button>
        </div>
      )}
    </div>
  );
}
