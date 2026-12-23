import type { ReactNode } from "react";

import { useIsImmersive } from "../../games/shared/hud/hudStore";
import { PlatformHeader, type PlatformSection } from "./PlatformHeader";

/** A page under the platform header: the hub's games, Magic, and every other game. */
export function GameShell({ current, children }: { current?: PlatformSection; children: ReactNode }) {
  // A match table in play takes the whole screen.
  const immersive = useIsImmersive();
  return (
    <div className="flex min-h-screen flex-col bg-abyss">
      {!immersive && <PlatformHeader current={current} />}
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
