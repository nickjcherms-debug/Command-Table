import { type CSSProperties, useEffect, useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { BuilderTheme } from "../deckbuilder/types";
import type { TourStep } from "./types";
import { useTour } from "./useTour";

const PAD = 6;
const CARD_WIDTH = 340;
const PHONE = 640;

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function measure(target: string | undefined): Rect | null {
  if (!target) return null;
  const element = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
  if (!element) return null;
  const box = element.getBoundingClientRect();
  if (box.width === 0 && box.height === 0) return null;
  return { top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 };
}

/**
 * The guided first game: dims the table around one element, explains it in a
 * small card ("Step 3 of 9"), and moves on when the person does what the step
 * asks (or presses Next on a reading step). "Do it for me" plays the step's
 * move. On phones the card is a bottom sheet. The table stays fully usable.
 */
export function SpotlightTour<V>({
  theme,
  steps,
  view,
  ended = false,
  onDone,
}: {
  theme: BuilderTheme;
  steps: TourStep<V>[];
  view: V | undefined;
  /** The game is over: the tour shows its last step. */
  ended?: boolean;
  onDone: (skipped: boolean) => void;
}) {
  const { t } = useTranslation("tutorial");
  const tour = useTour(steps, view, true, ended);
  const [rect, setRect] = useState<Rect | null>(null);
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.innerWidth < PHONE);
  // The card can shrink to a pill when it covers something; a new step opens it again.
  const [minimized, setMinimized] = useState<number | null>(null);
  const target = tour.ready ? tour.step?.target : undefined;

  useEffect(() => {
    if (tour.finished) onDone(false);
  }, [tour.finished, onDone]);

  // Bring the lit element into view when a step starts. On phones the step is a
  // bottom sheet, so the element goes near the top of the screen, above it.
  useEffect(() => {
    if (!target) return;
    const element = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
    if (!element) return;
    if (window.innerWidth < PHONE) {
      window.scrollTo({ top: window.scrollY + element.getBoundingClientRect().top - 64, behavior: "smooth" });
    } else {
      element.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [target, tour.index]);

  // Follow the element as the table changes, scrolls or resizes.
  useLayoutEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setRect(measure(target));
        setPhone(window.innerWidth < PHONE);
      });
    };
    update();
    const timer = setInterval(update, 400);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [target, view]);

  if (!tour.step) return null;

  if (!tour.ready) {
    return (
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
        <span className="rounded-full border px-4 py-2 text-sm shadow-lg" style={{ background: theme.panel, borderColor: theme.accent, color: theme.text }}>
          {t("waiting")}
        </span>
      </div>
    );
  }

  const step = tour.step;
  if (minimized === tour.index) {
    return (
      <>
        {rect && <div aria-hidden="true" className="pointer-events-none fixed z-40 rounded-lg" style={{ ...rect, boxShadow: `0 0 0 2px ${theme.accent}` }} />}
        <button
          type="button"
          onClick={() => setMinimized(null)}
          className="fixed bottom-4 left-4 z-50 min-h-11 rounded-full border px-4 text-sm shadow-lg"
          style={{ background: theme.panel, borderColor: theme.accent, color: theme.text }}
        >
          {t("stepOf", { n: tour.index + 1, total: steps.length })} · {t("show")}
        </button>
      </>
    );
  }
  const doIt = view && step.doIt ? step.doIt(view) : null;
  const last = tour.index === steps.length - 1;

  // Desktop: below the lit element when it fits, otherwise above; centred without a target.
  let cardStyle: CSSProperties;
  if (phone) {
    cardStyle = { left: 0, right: 0, bottom: 0 };
  } else if (rect) {
    const below = rect.top + rect.height + 12;
    const fitsBelow = below + 240 < window.innerHeight;
    cardStyle = {
      width: CARD_WIDTH,
      left: Math.min(Math.max(12, rect.left), window.innerWidth - CARD_WIDTH - 12),
      ...(fitsBelow ? { top: below } : { bottom: Math.max(12, window.innerHeight - rect.top + 12) }),
    };
  } else {
    cardStyle = { width: CARD_WIDTH, left: `calc(50% - ${CARD_WIDTH / 2}px)`, top: "30%" };
  }

  return (
    <>
      {/* Room at the end of the page, so the last part of the table can scroll above the phone sheet. */}
      {phone && <div aria-hidden="true" className="h-72" />}
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-40 rounded-lg transition-all duration-200"
          style={{ ...rect, boxShadow: `0 0 0 9999px rgba(0,0,0,0.55), 0 0 0 2px ${theme.accent}` }}
        />
      )}
      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-step-title"
        className={`fixed z-50 flex flex-col gap-2 border p-4 shadow-2xl ${phone ? "rounded-t-2xl" : "rounded-xl"}`}
        style={{ ...cardStyle, background: theme.panel, borderColor: theme.accent, color: theme.text }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs uppercase tracking-wide" style={{ color: theme.accent }}>
            {t("stepOf", { n: tour.index + 1, total: steps.length })}
          </span>
          <span className="flex items-center">
            <button type="button" onClick={() => setMinimized(tour.index)} className="min-h-11 min-w-11 px-2 text-sm" style={{ color: theme.muted }} aria-label={t("minimize")} title={t("minimize")}>
              —
            </button>
            <button type="button" onClick={() => onDone(true)} className="min-h-11 px-2 text-sm underline" style={{ color: theme.muted }}>
              {t("skip")}
            </button>
          </span>
        </div>
        <h2 id="tour-step-title" className={`${theme.headingFont} text-lg`} style={{ color: theme.accent }}>
          {step.title}
        </h2>
        <p className="text-sm leading-relaxed">{step.body}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {tour.index > 0 && (
            <button type="button" onClick={tour.back} className="min-h-11 rounded border px-3 text-sm" style={{ borderColor: theme.border }}>
              {t("back")}
            </button>
          )}
          <span className="flex-1" />
          {tour.waitsForAction ? (
            doIt && (
              <button type="button" onClick={doIt} className="min-h-11 rounded border px-3 text-sm" style={{ borderColor: theme.accent, color: theme.accent }}>
                {t("doIt")}
              </button>
            )
          ) : (
            <button type="button" onClick={tour.next} className="min-h-11 rounded px-4 text-sm font-semibold" style={{ background: theme.accent, color: theme.onAccent }}>
              {last ? t("finish") : t("next")}
            </button>
          )}
        </div>
      </section>
    </>
  );
}
