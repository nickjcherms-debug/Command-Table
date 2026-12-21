import { useId, type ReactNode } from "react";

/**
 * CommandTable's illustrated emblems: one brass medallion per game, inked
 * like a hand-drawn tabletop crest. These are original marks that hint at each
 * game's theme; the games' own logos belong to their publishers and are never
 * drawn here. Every motif sits on a 100-unit grid centred on (50, 50).
 */

export type EmblemGame = "mtg" | "lorcana" | "onepiece" | "digimon" | "fab" | "swu" | "gundam";

const INK = "#2a1a0e";
const BRASS = "#d4a64a";
const BRASS_LIGHT = "#f0d38a";
const PARCHMENT = "#f6ecd4";

interface Motif {
  /** The medallion's inner field. */
  field: string;
  art: ReactNode;
}

const ink = { stroke: INK, strokeWidth: 2.2, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

function Sparkle({ x, y, r, fill = BRASS_LIGHT }: { x: number; y: number; r: number; fill?: string }) {
  const k = r * 0.28;
  return <path d={`M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z`} fill={fill} />;
}

const MOTIFS: Record<EmblemGame, Motif> = {
  // An open grimoire with a spark of five-coloured magic rising from it.
  mtg: {
    field: "#3a2350",
    art: (
      <>
        <path d="M50 18L55 33L70 38L55 43L50 58L45 43L30 38L45 33Z" fill={BRASS_LIGHT} {...ink} />
        {(["#f7f1dc", "#4a8fd8", "#1d1622", "#d9452c", "#3f9a4f"] as const).map((color, i) => {
          const angle = Math.PI * (1.15 + i * 0.175);
          return <circle key={color} cx={50 + 27 * Math.cos(angle)} cy={46 + 27 * Math.sin(angle)} r="3.6" fill={color} {...ink} strokeWidth={1.4} />;
        })}
        <path d="M20 62Q35 55 50 62V78Q35 71 20 78Z" fill={PARCHMENT} {...ink} />
        <path d="M80 62Q65 55 50 62V78Q65 71 80 78Z" fill="#ebdcb8" {...ink} />
        <path d="M27 66Q35 62 44 65M27 71Q35 67 44 70M56 65Q65 62 73 66M56 70Q65 67 73 71" fill="none" stroke={INK} strokeWidth="1.1" opacity="0.55" />
      </>
    ),
  },
  // An inkwell and quill, with a ribbon of golden ink curling into stars.
  lorcana: {
    field: "#1c2a5e",
    art: (
      <>
        <path d="M24 46C14 36 22 20 37 24C47 27 45 39 38 37" fill="none" stroke={BRASS_LIGHT} strokeWidth="3.2" strokeLinecap="round" />
        <Sparkle x={22} y={24} r={5} />
        <Sparkle x={34} y={15} r={3.4} />
        <path d="M56 54C61 39 70 26 80 15C77 31 69 44 60 56Z" fill={PARCHMENT} {...ink} />
        <path d="M58 54C64 42 71 31 78 20" fill="none" stroke={INK} strokeWidth="1.1" />
        <path d="M36 58Q34 78 50 79Q66 78 64 58L58 52H42Z" fill="#2b4fa8" {...ink} />
        <rect x="41" y="45" width="18" height="8" rx="2" fill="#1a2f6b" {...ink} />
        <path d="M42 62Q44 72 50 73" fill="none" stroke="#9fc0ff" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
      </>
    ),
  },
  // A ship's wheel riding the waves.
  onepiece: {
    field: "#155e6e",
    art: (
      <>
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          return (
            <g key={i}>
              <path d={`M${50 + 6 * c} ${46 + 6 * s}L${50 + 29 * c} ${46 + 29 * s}`} stroke={INK} strokeWidth="6" strokeLinecap="round" />
              <path d={`M${50 + 6 * c} ${46 + 6 * s}L${50 + 29 * c} ${46 + 29 * s}`} stroke="#b87a3d" strokeWidth="3" strokeLinecap="round" />
            </g>
          );
        })}
        <circle cx="50" cy="46" r="19" fill="none" stroke={INK} strokeWidth="8" />
        <circle cx="50" cy="46" r="19" fill="none" stroke="#9a6330" strokeWidth="4.5" />
        <circle cx="50" cy="46" r="7" fill="#d9a35a" {...ink} />
        <circle cx="50" cy="46" r="2.4" fill={INK} />
        <path d="M14 74Q22 68 30 74T46 74T62 74T78 74T94 74V92H14Z" fill="#0d4250" {...ink} />
        <path d="M20 81Q26 77 32 81M50 82Q56 78 62 82" fill="none" stroke={PARCHMENT} strokeWidth="1.8" strokeLinecap="round" />
      </>
    ),
  },
  // An egg wrapped in circuitry, about to hatch.
  digimon: {
    field: "#0a1a14",
    art: (
      <>
        <ellipse cx="50" cy="52" rx="27" ry="31" fill="#39ff88" opacity="0.14" />
        <path d="M50 20C65 20 72 44 72 58C72 72 62 81 50 81C38 81 28 72 28 58C28 44 35 20 50 20Z" fill="#effff4" {...ink} />
        <path d="M29 52L36 46L43 53L50 46L57 53L64 46L71 52" fill="none" stroke="#14a85a" strokeWidth="3" strokeLinejoin="round" />
        <path d="M38 64H46V70M54 70V62H63M44 35V41H50" fill="none" stroke="#1597b8" strokeWidth="2" />
        <circle cx="46" cy="70" r="2.2" fill="#1597b8" />
        <circle cx="63" cy="62" r="2.2" fill="#1597b8" />
        <circle cx="50" cy="41" r="2.2" fill="#14a85a" />
        <path d="M57 26L61 31L58 35" fill="none" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
      </>
    ),
  },
  // A sword driven down through a battered shield, with one drop of blood.
  fab: {
    field: "#3b1515",
    art: (
      <>
        <path d="M50 24L73 32V50C73 64 63 74 50 81C37 74 27 64 27 50V32Z" fill="#6a7078" {...ink} />
        <path d="M50 30L67 36V50C67 61 60 69 50 75" fill="none" stroke="#9aa3ab" strokeWidth="2" />
        <path d="M33 42L38 46M63 64L66 60" stroke={INK} strokeWidth="1.4" />
        <path d="M46.5 12H53.5V60L50 66L46.5 60Z" fill="#e4eaee" {...ink} />
        <path d="M50 14V58" stroke="#a9b3bb" strokeWidth="1.2" />
        <rect x="34" y="62" width="32" height="6" rx="2" fill={BRASS} {...ink} />
        <rect x="47" y="68" width="6" height="11" fill="#5a2a18" {...ink} />
        <circle cx="50" cy="82" r="4" fill={BRASS} {...ink} />
        <path d="M63 40C63 40 58 47 58 50A5 5 0 0 0 68 50C68 47 63 40 63 40Z" fill="#d12f25" {...ink} strokeWidth={1.6} />
      </>
    ),
  },
  // A ringed planet with a starfighter streaking past.
  swu: {
    field: "#0c1438",
    art: (
      <>
        {[[22, 24], [74, 70], [30, 76], [80, 40], [64, 18]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill={PARCHMENT} />
        ))}
        <Sparkle x={26} y={42} r={3.5} fill="#e4f4ff" />
        <path d="M18 62A32 9 -18 0 1 80 42" fill="none" stroke="#ffb347" strokeWidth="3.5" />
        <circle cx="47" cy="54" r="17" fill="#3b63b8" {...ink} />
        <path d="M32 48Q47 44 62 49M31 57Q47 53 63 58" fill="none" stroke="#7fa6f0" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M80 42A32 9 -18 0 1 18 62" fill="none" stroke="#ffb347" strokeWidth="3.5" />
        <path d="M56 30L84 18" stroke="#5cc8ff" strokeWidth="3" strokeLinecap="round" opacity="0.85" />
        <path d="M84 18L76 16L78 22Z" fill="#e4f4ff" {...ink} strokeWidth={1.4} />
      </>
    ),
  },
  // A mobile-suit helm with a glowing visor and side sensor fins.
  gundam: {
    field: "#2b3038",
    art: (
      <>
        <path d="M24 42L20 22L30 36ZM76 42L80 22L70 36Z" fill="#f5c518" {...ink} />
        <path d="M30 46L36 28H64L70 46L66 70L50 79L34 70Z" fill="#eef2f6" {...ink} />
        <path d="M43 28L50 20L57 28" fill="#d8322a" {...ink} />
        <path d="M36 47H64L60 58H40Z" fill="#162232" {...ink} />
        <rect x="41" y="50" width="7" height="3" rx="1" fill="#5cf2ff" />
        <rect x="52" y="50" width="7" height="3" rx="1" fill="#5cf2ff" />
        <path d="M42 63H58M44 67H56" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
        <path d="M45 71H55L50 76Z" fill="#d8322a" {...ink} strokeWidth={1.4} />
      </>
    ),
  },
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
        <g clipPath={`url(#${id}-clip)`}>{motif.art}</g>
        <path d="M24 26A33 33 0 0 1 58 13" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.18" />
      </g>
    </svg>
  );
}

/**
 * CommandTable's mark: a round felt table seen from above, three cards fanned
 * across it, ringed in brass.
 */
export function CommandTableMark({ size = 48, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id={`${id}-felt`} cx="45%" cy="40%" r="70%">
          <stop offset="0" stopColor="#2f8257" />
          <stop offset="1" stopColor="#123f2a" />
        </radialGradient>
        <radialGradient id={`${id}-brass`} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor={BRASS_LIGHT} />
          <stop offset="0.55" stopColor={BRASS} />
          <stop offset="1" stopColor="#8a6424" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="51.5" r="47" fill={INK} opacity="0.35" />
      <circle cx="50" cy="50" r="47" fill="#6b4426" stroke={INK} strokeWidth="2.4" />
      <circle cx="50" cy="50" r="41" fill={`url(#${id}-brass)`} stroke={INK} strokeWidth="1.6" />
      <circle cx="50" cy="50" r="36" fill={`url(#${id}-felt)`} stroke={INK} strokeWidth="2" />
      <circle cx="50" cy="50" r="31" fill="none" stroke={BRASS_LIGHT} strokeWidth="0.9" strokeDasharray="2 3" opacity="0.7" />
      {[-24, 0, 24].map((angle, i) => (
        <g key={angle} transform={`rotate(${angle} 50 74)`}>
          <rect x="38" y="24" width="24" height="34" rx="3" fill={i === 1 ? PARCHMENT : "#e8d9b4"} stroke={INK} strokeWidth="2" />
          <rect x="41.5" y="27.5" width="17" height="27" rx="1.6" fill="none" stroke={i === 1 ? BRASS : "#b98d3e"} strokeWidth="1.2" />
        </g>
      ))}
      <path d="M50 33L53 40L60 41L55 46L56 53L50 49.5L44 53L45 46L40 41L47 40Z" fill={BRASS} stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/** The mark with the wordmark beside it. */
export function CommandTableLogo({ size = 44 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-3">
      <CommandTableMark size={size} />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[22px] font-bold tracking-[0.16em] text-[#f6ecd4] [text-shadow:0_2px_0_#2a1a0e]">COMMAND</span>
        <span className="font-display text-[13px] font-semibold tracking-[0.62em] text-[#e2b85e]">TABLE</span>
      </span>
    </span>
  );
}
