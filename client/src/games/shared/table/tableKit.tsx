import { Children, type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

/** Colors come from the scene's --m-* variables (scenes.css), so every game shares these parts. */
export const primaryButton = "min-h-11 rounded-lg bg-(--m-accent) px-4 text-sm font-bold text-(--m-on-accent) hover:brightness-110 disabled:opacity-40";
export const quietButton = "min-h-11 rounded-lg border border-(--m-line) bg-(--m-panel) px-4 text-sm font-semibold text-(--m-ink) hover:border-(--m-accent)";
export const panel = "rounded-xl border border-(--m-line) bg-(--m-panel) text-(--m-ink)";

const backWidth = "w-(--m-pile)";

/** A face-down card, drawn in the scene's colors. */
export function CardBack({ className = backWidth, label }: { className?: string; label?: string }) {
  return <span {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} className={`match-back block aspect-[5/7] shrink-0 rounded-md ${className}`} />;
}

/** A pile in its place on the playmat: a stack of backs, or its top card, with the count. Opens when there is something to look through. */
export function Pile({ label, count, children, onOpen }: { label: string; count: number; children?: ReactNode; onOpen?: () => void }) {
  const face = (
    <>
      <span className={`relative block ${backWidth}`}>
        {children ?? (count > 0 ? <CardBack className="w-full" /> : <span className="block aspect-[5/7] w-full rounded-md border border-dashed border-(--m-line)" />)}
        <span aria-hidden="true" className="absolute left-1/2 top-1/2 min-w-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-(--m-chip) px-1.5 text-center text-xs font-bold leading-6 tabular-nums text-(--m-chip-ink)">{count}</span>
      </span>
      <span aria-hidden="true" className="max-w-20 truncate text-[11px] font-bold">{label}</span>
    </>
  );
  const box = "flex shrink-0 flex-col items-center gap-0.5";
  return onOpen && count > 0 ? (
    <button type="button" onClick={onOpen} aria-label={`${label}: ${count}`} className={`${box} rounded-md hover:brightness-110`}>{face}</button>
  ) : (
    <div role="img" aria-label={`${label}: ${count}`} className={box}>{face}</div>
  );
}

/** Your hand: a row on phones, a fan on wider screens (scenes.css). */
export function HandFan({ label, children }: { label: string; children: ReactNode }) {
  const held = Children.toArray(children);
  return (
    <section aria-label={label} className="match-hand">
      <div className="match-fan">
        {held.map((card, i) => (
          <div key={i} className="match-held" style={{ "--i": i - (held.length - 1) / 2, "--n": held.length } as CSSProperties}>{card}</div>
        ))}
      </div>
    </section>
  );
}

/** Small squares or drops for ready and used resources, used ones on their side when `turned`. The caller names the row for screen readers. */
export function Pips({ ready, total, label, turned = false, className = "h-5 w-4 rounded-sm" }: { ready: number; total: number; label: string; turned?: boolean; className?: string }) {
  return (
    <span role="img" aria-label={label} className={`flex flex-wrap ${turned ? "gap-2" : "gap-1"}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`border border-(--m-pip) ${i < ready ? "bg-(--m-pip)" : `bg-transparent ${turned ? "rotate-90" : ""}`} ${className}`} />
      ))}
    </span>
  );
}

/** A window over the table: a pile's cards, the log. Closes on Escape or a click outside. */
export function TableDialog({ title, closeLabel, onClose, children }: { title: string; closeLabel: string; onClose: () => void; children: ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()} className={`${panel} flex max-h-[80dvh] w-full max-w-3xl flex-col p-4`}>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg">{title}</h2>
          <button ref={close} type="button" onClick={onClose} className="min-h-11 px-3 text-sm underline">{closeLabel}</button>
        </div>
        <div className="min-h-0 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

/**
 * What the player can do now: a bar along the bottom on phones, the lower right
 * corner on wider screens. `sheet` (a question, or the picked card) opens above
 * the buttons, with a close button when `onClose` is given.
 */
export function ActionDock({ sheet, closeLabel, onClose, children }: { sheet?: ReactNode; closeLabel?: string; onClose?: () => void; children?: ReactNode }) {
  return (
    <aside className="match-dock z-30 flex flex-col gap-2">
      {sheet && (
        <div className={`${panel} flex max-h-[46dvh] flex-col gap-2 overflow-y-auto p-3 shadow-2xl lg:max-h-[62dvh]`}>
          {onClose && <button type="button" onClick={onClose} aria-label={closeLabel} className="sticky top-0 -mb-11 grid h-11 w-11 shrink-0 place-items-center self-end rounded-full bg-(--m-panel) text-xl">×</button>}
          {sheet}
        </div>
      )}
      <div className="flex flex-wrap items-stretch gap-2 empty:hidden lg:flex-col">{children}</div>
    </aside>
  );
}

/** Concede, asking once more before it does. */
export function ConcedeButton({ label, confirmLabel, onConcede }: { label: string; confirmLabel: string; onConcede: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <button
      type="button"
      onClick={() => (asking ? onConcede() : setAsking(true))}
      onBlur={() => setAsking(false)}
      className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${asking ? "bg-red-800 text-white" : "border border-(--m-line) bg-(--m-panel) text-(--m-ink)"}`}
    >
      {asking ? confirmLabel : label}
    </button>
  );
}
