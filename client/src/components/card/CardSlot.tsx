import type { ReactNode } from "react";

/**
 * A card-shaped frame for a `CardImage` outside the match table. `CardImage`
 * sizes itself from the table's `--card-w`/`--card-h`; here it fills the frame,
 * so give it `className="!h-full !w-full"`.
 */
export function CardSlot({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`aspect-[63/88] overflow-hidden rounded-[6%] bg-abyss [&>div]:h-full [&>div]:w-full ${className}`}>
      {children}
    </div>
  );
}
