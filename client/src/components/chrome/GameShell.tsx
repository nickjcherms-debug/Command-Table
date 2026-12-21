import type { ReactNode } from "react";

import { PlatformHeader, type PlatformSection } from "./PlatformHeader";

/** A page under the platform header: the hub's games, Magic, and every other game. */
export function GameShell({ current, children }: { current?: PlatformSection; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-abyss">
      <PlatformHeader current={current} />
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
