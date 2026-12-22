import { useId } from "react";

import digimonArt from "../../assets/emblems/digimon.webp";
import fabArt from "../../assets/emblems/fab.webp";
import gundamArt from "../../assets/emblems/gundam.webp";
import lorcanaArt from "../../assets/emblems/lorcana.webp";
import mtgArt from "../../assets/emblems/mtg.webp";
import onepieceArt from "../../assets/emblems/onepiece.webp";
import portalArt from "../../assets/emblems/portal.webp";
import swuArt from "../../assets/emblems/swu.webp";

/**
 * CommandTable's emblems: one gold medallion per game, holding the project's
 * own artwork for that game (grimoire, ink and quill, ship's wheel, circuit egg,
 * winged blade, ringed planet, mecha crest). These are original marks that hint
 * at each game's theme; the games' own logos belong to their publishers and are
 * never used here. Everything sits on a 100-unit grid centred on (50, 50).
 */

export type EmblemGame = "mtg" | "lorcana" | "onepiece" | "digimon" | "fab" | "swu" | "gundam";

const INK = "#2a1a0e";
const BRASS = "#d4a64a";
const BRASS_LIGHT = "#f0d38a";

interface Motif {
  /** The medallion's inner field, shown wherever the artwork is transparent. */
  field: string;
  art: string;
}

const MOTIFS: Record<EmblemGame, Motif> = {
  mtg: { field: "#3a2350", art: mtgArt },
  lorcana: { field: "#f3e8cf", art: lorcanaArt },
  onepiece: { field: "#1a1a1a", art: onepieceArt },
  digimon: { field: "#0a1a14", art: digimonArt },
  fab: { field: "#1d201f", art: fabArt },
  swu: { field: "#0c1438", art: swuArt },
  gundam: { field: "#050505", art: gundamArt },
};

/** A brass medallion for one game. Decorative unless given a title. */
export function GameEmblem({ game, size = 64, title, className }: { game: EmblemGame; size?: number; title?: string; className?: string }) {
  const id = useId().replace(/:/g, "");
  const motif = MOTIFS[game];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={className}
    >
      <defs>
        {/* A faint wobble so the linework reads as hand-inked. */}
        <filter id={`${id}-ink`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="1.6" />
        </filter>
        <radialGradient id={`${id}-brass`} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor={BRASS_LIGHT} />
          <stop offset="0.55" stopColor={BRASS} />
          <stop offset="1" stopColor="#8a6424" />
        </radialGradient>
        <radialGradient id={`${id}-field`} cx="40%" cy="35%" r="75%">
          <stop offset="0" stopColor={motif.field} stopOpacity="0.75" />
          <stop offset="1" stopColor={motif.field} />
        </radialGradient>
        <clipPath id={`${id}-clip`}>
          <circle cx="50" cy="50" r="39" />
        </clipPath>
      </defs>
      <g filter={`url(#${id}-ink)`}>
        <circle cx="50" cy="51.5" r="47" fill={INK} opacity="0.35" />
        <circle cx="50" cy="50" r="47" fill={`url(#${id}-brass)`} stroke={INK} strokeWidth="2.4" />
        <circle cx="50" cy="50" r="43" fill="none" stroke={INK} strokeWidth="0.9" strokeDasharray="2.5 3" opacity="0.6" />
        <circle cx="50" cy="50" r="39" fill={motif.field} stroke={INK} strokeWidth="2.4" />
        <circle cx="50" cy="50" r="39" fill={`url(#${id}-field)`} />
      </g>
      <g clipPath={`url(#${id}-clip)`}>
        <image href={motif.art} x="11" y="11" width="78" height="78" preserveAspectRatio="xMidYMid slice" />
      </g>
      <circle cx="50" cy="50" r="39" fill="none" stroke={INK} strokeWidth="2.4" />
      <path d="M24 26A33 33 0 0 1 58 13" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.18" />
    </svg>
  );
}

/** CommandTable's mark: the violet portal inside a gold ring on stone. */
export function CommandTableMark({ size = 48, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id={`${id}-felt`} cx="50%" cy="55%" r="65%">
          <stop offset="0" stopColor="#6d3fc0" />
          <stop offset="1" stopColor="#1a1030" />
        </radialGradient>
        <radialGradient id={`${id}-brass`} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor={BRASS_LIGHT} />
          <stop offset="0.55" stopColor={BRASS} />
          <stop offset="1" stopColor="#8a6424" />
        </radialGradient>
        <clipPath id={`${id}-clip`}>
          <circle cx="50" cy="50" r="36" />
        </clipPath>
      </defs>
      <circle cx="50" cy="51.5" r="47" fill={INK} opacity="0.35" />
      <circle cx="50" cy="50" r="47" fill="#352c48" stroke={INK} strokeWidth="2.4" />
      <circle cx="50" cy="50" r="41" fill={`url(#${id}-brass)`} stroke={INK} strokeWidth="1.6" />
      <circle cx="50" cy="50" r="36" fill={`url(#${id}-felt)`} />
      <g clipPath={`url(#${id}-clip)`}>
        <image href={portalArt} x="15" y="15" width="70" height="70" preserveAspectRatio="xMidYMid meet" />
      </g>
      <circle cx="50" cy="50" r="36" fill="none" stroke={INK} strokeWidth="2" />
    </svg>
  );
}

/** The mark with the wordmark beside it, on one line in gold. */
export function CommandTableLogo({ size = 44 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-3">
      <CommandTableMark size={size} />
      <span className="font-book text-[24px] font-medium tracking-[0.04em] text-ember-bright [text-shadow:0_2px_0_#0e0a16]">
        Command<span className="italic text-parchment">Table</span>
      </span>
    </span>
  );
}
