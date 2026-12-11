import type { ReactNode } from "react";

interface GrimoireModeCardProps {
  /** Small numeral printed in the top corner (e.g. "i", "ii"). */
  numeral: string;
  title: string;
  description: string;
  /** Footer call to action, e.g. the shared "Enter" label. */
  enterLabel: string;
  /** Optional glyph shown opposite the numeral. */
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

/**
 * A grimoire "page" for choosing a mode: numeral and glyph across the top, the
 * mode name in the grimoire face, a short description, and an Enter footer.
 * Used where a section offers several ways in (the draft modes); the home page
 * arcana are the taller tarot variant of the same grammar.
 */
export function GrimoireModeCard({
  numeral,
  title,
  description,
  enterLabel,
  icon,
  onClick,
  disabled = false,
}: GrimoireModeCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group flex min-h-[220px] w-full flex-col gap-3 rounded-[16px] border border-ember/40 bg-[#1b1229] px-5 pb-5 pt-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-ember/80 hover:shadow-[0_14px_34px_rgba(0,0,0,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/70 disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:translate-y-0 disabled:hover:border-ember/40 disabled:hover:shadow-none"
    >
      <span className="flex w-full items-start justify-between gap-3">
        <span className="font-grimoire text-[22px] font-semibold italic leading-none text-ember">{numeral}</span>
        {icon && <span aria-hidden="true" className="text-arcane-soft">{icon}</span>}
      </span>
      <span className="font-grimoire text-[28px] font-bold leading-[1.05] text-ember-text">{title}</span>
      <span className="text-sm leading-relaxed text-fg-muted">{description}</span>
      <span className="mt-auto pt-1 text-[11px] font-bold uppercase tracking-[0.16em] text-ember">
        {enterLabel}
      </span>
    </button>
  );
}
