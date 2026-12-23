import { CardLens } from "./CardLens";
import { useRef, type ReactNode } from "react";

import "./scenes.css";
import { useImmersiveMatch } from "../hud/hudStore";

export type SceneName = "onepiece" | "lorcana" | "digimon" | "fab" | "swu" | "gundam";

/**
 * The full-screen backdrop behind a hub game's table. Its slow animation is
 * CSS only (scenes.css) and holds still for people who turn motion off.
 */
export function MatchScene({ scene, testId, className = "", attrs, children }: { scene: SceneName; testId: string; className?: string; attrs?: Record<`data-${string}`, string | number>; children: ReactNode }) {
  useImmersiveMatch();
  const table = useRef<HTMLDivElement>(null);
  return (
    <div ref={table} {...attrs} data-testid={testId} data-scene={scene} className={`match-scene ${className}`}>
      <div aria-hidden="true" className="match-backdrop"><i /><i /><i /><i /></div>
      {children}
      <CardLens table={table} />
    </div>
  );
}
