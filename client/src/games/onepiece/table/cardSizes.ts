/** Card widths; the board's cards shrink on phones so five Characters fit across. */
export const CARD_SIZES = {
  xs: "w-[48px]",
  sm: "w-[52px] sm:w-[64px]",
  md: "w-[56px] sm:w-[86px]",
  lg: "w-[80px] sm:w-[108px]",
} as const;

export type CardSize = keyof typeof CARD_SIZES;
