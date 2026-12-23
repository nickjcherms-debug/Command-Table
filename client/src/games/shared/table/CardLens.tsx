import { useEffect, useState, type RefObject } from "react";

type Preview = { name: string; text: string; image?: string; right: boolean };

// Only face-up renderers opt in. Never query the card database or inspect the other seat.
function face(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>("[data-lens-name]") ??
    target.closest("button")?.querySelector<HTMLElement>("[data-lens-name]") ?? null;
}

export function CardLens({ table }: { table: RefObject<HTMLDivElement | null> }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => {
    const root = table.current;
    if (!root) return;
    let active: HTMLElement | null = null;
    let pointerFocus = false;
    let timer: number | undefined;
    const clear = () => {
      window.clearTimeout(timer);
      observer.disconnect();
      active = null;
      setPreview(null);
    };
    // A seat handoff or a reused slot must never retain a previous card's face.
    const observer = new MutationObserver((records) => {
      if (!active || !root.contains(active) || records.some((record) => record.target === active)) clear();
    });
    function show(event: PointerEvent | FocusEvent) {
      if ("pointerType" in event && event.pointerType !== "mouse") return;
      if (event.type === "focusin" && pointerFocus) return;
      const card = face(event.target);
      if (active === card) return;
      clear();
      if (!card || !root?.contains(card)) return;
      active = card;
      observer.observe(root, { childList: true, subtree: true, attributeFilter: ["data-lens-name", "data-lens-text"] });
      timer = window.setTimeout(() => {
        if (!card.dataset.lensName || !card.isConnected) return;
        const rect = card.getBoundingClientRect();
        const art = card.querySelector("img");
        setPreview({
          name: card.dataset.lensName,
          text: card.dataset.lensText ?? "",
          image: art?.currentSrc || art?.src,
          right: rect.left + rect.width / 2 < window.innerWidth / 2,
        });
      }, event.type === "focusin" ? 0 : 280);
    }
    const leave = (event: PointerEvent | FocusEvent) => {
      if (active && face(event.relatedTarget) !== active) clear();
    };
    const press = () => { pointerFocus = true; clear(); };
    const escape = (event: KeyboardEvent) => { pointerFocus = false; if (event.key === "Escape") clear(); };
    root.addEventListener("pointerover", show);
    root.addEventListener("pointerout", leave);
    root.addEventListener("focusin", show);
    root.addEventListener("focusout", leave);
    root.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", clear);
    window.addEventListener("scroll", clear, true);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      root.removeEventListener("pointerover", show);
      root.removeEventListener("pointerout", leave);
      root.removeEventListener("focusin", show);
      root.removeEventListener("focusout", leave);
      root.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", clear);
      window.removeEventListener("scroll", clear, true);
    };
  }, [table]);

  if (!preview) return null;
  return (
    <aside aria-hidden="true" data-testid="card-lens" className={`pointer-events-none fixed top-1/2 z-[70] flex max-h-[88dvh] w-[min(21rem,44vw)] -translate-y-1/2 flex-col gap-2 overflow-hidden rounded-2xl border border-(--m-accent) bg-(--m-panel) p-3 text-(--m-ink) shadow-2xl ${preview.right ? "right-3" : "left-3"}`}>
      {preview.image && <img key={preview.image} src={preview.image} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} className="mx-auto max-h-[48dvh] min-h-0 rounded-lg object-contain" />}
      <strong className="text-lg leading-tight text-(--m-accent)">{preview.name}</strong>
      {preview.text && <p className="whitespace-pre-line text-sm leading-relaxed">{preview.text}</p>}
    </aside>
  );
}
