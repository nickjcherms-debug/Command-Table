import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * A right-click menu at a point on screen: kept inside the viewport, closed by
 * a press outside it, Escape, window blur or resize. The board-background menu
 * and the card menu share it.
 */
export function ContextMenuShell({
  x,
  y,
  onClose,
  label,
  children,
}: {
  x: number;
  y: number;
  onClose: () => void;
  /** Accessible name for the menu. */
  label?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxLeft = window.innerWidth - rect.width - 8;
    const maxTop = window.innerHeight - rect.height - 8;
    setPosition({
      left: Math.max(8, Math.min(x, maxLeft)),
      top: Math.max(8, Math.min(y, maxTop)),
    });
  }, [x, y]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className="fixed z-[110] w-60 rounded-[10px] border border-ember/50 bg-[#140d20]/97 p-1 shadow-[0_14px_36px_rgba(0,0,0,0.55)] backdrop-blur-sm"
      style={{ left: position.left, top: position.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>
  );
}

export function ContextMenuItem({
  label,
  onClick,
  shortcut,
  icon,
  emphasis = false,
}: {
  label: string;
  onClick: () => void;
  shortcut?: string;
  icon?: ReactNode;
  /** The menu's headline action, set in gold. */
  emphasis?: boolean;
}) {
  return (
    <button
      role="menuitem"
      type="button"
      onClick={onClick}
      className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-[7px] px-3 py-2 text-left text-sm transition-colors ${
        emphasis
          ? "font-semibold text-ember-text hover:bg-[#2a1b3d]"
          : "text-slate-200 hover:bg-white/10"
      }`}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        {icon}
        <span>{label}</span>
      </span>
      {shortcut && <span className="font-mono text-xs text-fg-meta">{shortcut}</span>}
    </button>
  );
}

export function ContextMenuDivider() {
  return <div role="separator" className="mx-2 my-1 h-px bg-white/10" />;
}
