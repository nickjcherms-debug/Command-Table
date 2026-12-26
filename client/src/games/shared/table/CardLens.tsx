import { useEffect, useState, type RefObject } from "react";

type Preview = { name: string; text: string; image?: string; sideways: boolean; digimon: boolean; right: boolean };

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
          digimon: root.dataset.scene === "digimon",
          name: card.dataset.lensName,
          text: card.dataset.lensText ?? "",
          image: art?.currentSrc || art?.src,
          sideways: art?.classList.contains("match-sideways") ?? false,
          right: rect.left + rect.width / 2 < window.innerWidth / 2,
        });
      }, event.type === "focusin" ? 0 : 280);
    }
    const leave = (event: PointerEvent | FocusEvent) => {
      if (active && face(event.relatedTarget) !== active) clear();
    };
    const scrollRules = (event: WheelEvent) => {
      if (root.dataset.scene !== "digimon" || !active || face(event.target) !== active || event.ctrlKey || !event.deltaY) return;
      const rules = root.querySelector<HTMLElement>("[data-zoom-rules]");
      if (!rules || rules.scrollHeight <= rules.clientHeight) return;
      event.preventDefault();
      event.stopPropagation();
      rules.scrollTop += event.deltaY * (event.deltaMode === 1 ? 18 : 1);
    };
    const press = () => { pointerFocus = true; clear(); };
    const escape = (event: KeyboardEvent) => { pointerFocus = false; if (event.key === "Escape") clear(); };
    root.addEventListener("wheel", scrollRules, { passive: false, capture: true });
    root.addEventListener("pointerover", show);
    root.addEventListener("pointerout", leave);
    root.addEventListener("focusin", show);
    root.addEventListener("focusout", leave);
    root.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", clear);
    const onScroll = (event: Event) => {
      if (!(event.target instanceof Element && event.target.hasAttribute("data-zoom-rules"))) clear();
    };
    window.addEventListener("scroll", onScroll, true);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      root.removeEventListener("wheel", scrollRules, true);
      root.removeEventListener("pointerover", show);
      root.removeEventListener("pointerout", leave);
      root.removeEventListener("focusin", show);
      root.removeEventListener("focusout", leave);
      root.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", clear);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [table]);

  if (!preview) return null;
  if (preview.digimon) {
    return (
      <aside
        aria-hidden="true"
        data-testid="card-lens"
        className={`pointer-events-none fixed top-1/2 z-[70] flex max-h-[92dvh] w-[min(38rem,47vw)] -translate-y-1/2 gap-4 overflow-hidden rounded-2xl border border-(--m-accent) bg-(--m-panel) p-4 text-(--m-ink) shadow-2xl max-lg:flex-col ${preview.right ? "right-3" : "left-3"}`}
      >
        {preview.image && (
          <img key={preview.image} src={preview.image} alt="" referrerPolicy="no-referrer"
            className="max-h-[80dvh] w-[46%] shrink-0 self-center rounded-lg object-contain max-lg:max-h-[40dvh] max-lg:w-full"
            onError={(event) => { event.currentTarget.hidden = true; }} />
        )}
        <div data-zoom-rules="" className="min-h-0 min-w-0 overflow-y-auto text-left">
          <strong className="text-lg leading-tight text-(--m-accent)">{preview.name}</strong>
          {preview.text && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{preview.text}</p>}
        </div>
      </aside>
    );
  }
  return (
    <aside aria-hidden="true" data-testid="card-lens" className={`pointer-events-none fixed top-1/2 z-[70] flex max-h-[88dvh] w-[min(21rem,44vw)] -translate-y-1/2 flex-col gap-2 overflow-hidden rounded-2xl border border-(--m-accent) bg-(--m-panel) p-3 text-(--m-ink) shadow-2xl ${preview.right ? "right-3" : "left-3"}`}>
      {preview.image && (preview.sideways ? (
        <span className="relative aspect-[7/5] w-full shrink-0 overflow-hidden rounded-lg"><img key={preview.image} src={preview.image} alt="" referrerPolicy="no-referrer" className="match-sideways" /></span>
      ) : (
        <img key={preview.image} src={preview.image} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} className="mx-auto max-h-[48dvh] min-h-0 rounded-lg object-contain" />
      ))}
      <strong className="text-lg leading-tight text-(--m-accent)">{preview.name}</strong>
      {preview.text && <p className="whitespace-pre-line text-sm leading-relaxed">{preview.text}</p>}
    </aside>
  );
}
