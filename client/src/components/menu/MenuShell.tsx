import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useInShell } from "../chrome/ShellContext";

interface MenuShellProps {
  eyebrow?: string;
  title?: string;
  /** Section seal shown beside the eyebrow and title: a file name under
   *  `/icons/sections/` (e.g. `"play"`), the grimoire icon for that section. */
  sigil?: string;
  description?: string;
  /** Custom header node, rendered in place of the eyebrow/title/description for
   *  panes whose masthead doesn't fit that model (e.g. the home dashboard's
   *  brand lockup). Lets every pane share this one centered layout. */
  header?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  layout?: "split" | "stacked";
  /** Tailwind max-width class for the embedded content column. Defaults to
   *  `max-w-none`: menu panes fill the window (with side gutters) and their
   *  grids add columns as it widens. Override per-pane for a narrow form (e.g.
   *  the lobby's host setup). The in-game HUD does not use this shell. */
  contentWidthClass?: string;
  /** Reduce embedded top padding when page progress already lives in shell chrome. */
  compactTopPadding?: boolean;
  /** Allow a responsive embedded pane to consume the shell's available height. */
  fillEmbeddedHeight?: boolean;
  /** With `fillEmbeddedHeight`, how content taller than the shell behaves:
   *  `contain` holds the column at the shell's height for panes that scroll
   *  inside themselves; `grow` lets the column grow with its content, so a
   *  scrolling scene reaches the content and the column's bottom padding. */
  embeddedOverflow?: "contain" | "grow";
}

export function MenuShell({
  eyebrow,
  title,
  sigil,
  description,
  header,
  aside,
  children,
  layout = "split",
  contentWidthClass,
  compactTopPadding = false,
  fillEmbeddedHeight = false,
  embeddedOverflow = "contain",
}: MenuShellProps) {
  // Inside the modern shell every pane reads left-aligned and top-anchored, the
  // way the design-system handoff embeds them (Scene's `embedded ? flex-start :
  // center`). A page's stacked/split choice only governs its *standalone* look;
  // the shell forces the left-aligned, full-width presentation regardless.
  const embedded = useInShell();
  const embeddedHeightFill = embedded && fillEmbeddedHeight;
  // A growing column keeps its content-based minimum height instead of being
  // pinned to the shell's height.
  const fill = embeddedOverflow === "grow"
    ? { column: "flex-1", boundary: "flex-1 flex flex-col" }
    : { column: "h-full min-h-0 flex-1", boundary: "min-h-0 flex-1 flex flex-col" };
  const centered = layout === "stacked" && !embedded;
  // Match the home dashboard exactly: a single centered container the content
  // fills, so header and content share a left edge AND the whole block stays
  // centered as the viewport grows (vs. a narrow block pinned left in a wider
  // container, which drifts off-centre).
  const widthClass = embedded ? (contentWidthClass ?? "max-w-none") : "max-w-none";
  // Headerless panes (e.g. the multi-phase draft flows that render their own
  // per-phase titles) pass only children. Skip the masthead `<section>` entirely
  // so they don't inherit a stray `gap-8` above their content.
  const hasHeader = Boolean(header || eyebrow || title || description || aside);

  return (
    <div
      className={[
        "relative z-10 mx-auto flex w-full flex-col justify-start",
        widthClass,
        embeddedHeightFill ? fill.column : "",
        embedded
          ? compactTopPadding
            ? "px-4 pb-9 pt-1 sm:px-6 lg:px-10 2xl:px-14"
            : "px-4 py-9 sm:px-6 lg:px-10 2xl:px-14"
          : "min-h-screen px-4 py-16 sm:px-6 lg:px-10 2xl:px-14",
      ].join(" ")}
    >
      <div
        className={[
          centered
            ? "flex flex-col items-center gap-8"
            : layout === "stacked"
              ? "flex flex-col items-start gap-8"
              : "grid items-start gap-8 lg:grid-cols-[minmax(0,0.84fr)_minmax(0,1.16fr)]",
          embeddedHeightFill ? fill.boundary : "",
        ].filter(Boolean).join(" ")}
      >
        {hasHeader && (
          <section className={`flex w-full flex-col ${centered ? "items-center" : "items-start"}`}>
            {header ?? (
              <div className={`flex w-full flex-col gap-4 sm:flex-row sm:items-center sm:gap-5 ${centered ? "items-center sm:justify-center" : ""}`}>
                {sigil && (
                  <img
                    src={`/icons/sections/${sigil}.png`}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="h-14 w-14 shrink-0 sm:h-[72px] sm:w-[72px]"
                  />
                )}
                <div className={`flex min-w-0 flex-col ${centered ? "items-center" : "items-start"}`}>
                  {eyebrow && (
                    <div className="text-xs font-semibold uppercase tracking-[0.22em] text-ember">
                      {eyebrow}
                    </div>
                  )}
                  {title && (
                    <h1
                      className={[
                        "text-balance font-grimoire text-[2.4rem] font-semibold leading-[1.02] text-ember-text sm:text-[3.1rem]",
                        eyebrow ? "mt-2" : "",
                        centered ? "max-w-3xl text-center" : "max-w-2xl",
                      ].join(" ")}
                    >
                      {title}
                    </h1>
                  )}
                  {description && (
                    <p
                      className={[
                        "mt-3 text-[0.97rem] italic leading-7 text-fg-muted",
                        centered ? "max-w-3xl text-center" : "max-w-2xl",
                      ].join(" ")}
                    >
                      {description}
                    </p>
                  )}
                </div>
              </div>
            )}
            {aside && (
              <div className="mt-6 w-full">
                {aside}
              </div>
            )}
          </section>
        )}

        <section
          className={[
<<<<<<< ours
            centered ? "flex w-full justify-center" : "w-full",
            embeddedHeightFill ? "min-h-0 flex-1 flex flex-col" : "",
=======
            centered ? "flex w-full max-w-5xl justify-center" : "w-full",
            embeddedHeightFill ? fill.boundary : "",
>>>>>>> theirs
          ].filter(Boolean).join(" ")}
        >
          {children}
        </section>
      </div>
      {!embedded && <MenuFooterDisclaimer />}
    </div>
  );
}

function MenuFooterDisclaimer() {
  const { t } = useTranslation("menu");
  return (
    <p className="mt-16 text-center text-[0.68rem] leading-5 text-slate-500/70">
      {t("shell.disclaimer")}
    </p>
  );
}

interface MenuPanelProps {
  children: ReactNode;
  className?: string;
}

export function MenuPanel({ children, className }: MenuPanelProps) {
  return (
    <div
      className={[
        "surface-card rounded-[10px] border border-white/10 p-5 shadow-[0_12px_32px_rgba(0,0,0,0.28)] backdrop-blur-md",
        className,
      ].filter(Boolean).join(" ")}
    >
      {children}
    </div>
  );
}

interface MenuShortcutHintProps {
  label: string;
  value: string;
}

export function MenuShortcutHint({ label, value }: MenuShortcutHintProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-black/16 px-4 py-3">
      <span className="text-[0.68rem] uppercase tracking-[0.24em] text-slate-500">{label}</span>
      <span className="rounded-full border border-white/10 bg-white/6 px-3 py-1 text-xs font-medium tracking-[0.18em] text-slate-200">
        {value}
      </span>
    </div>
  );
}
