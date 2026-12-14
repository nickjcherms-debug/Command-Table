import { useEffect, useState } from "react";

import type { ObjectId } from "../../adapter/types.ts";
import { usePlayerId } from "../../hooks/usePlayerId.ts";
import { useGameStore } from "../../stores/gameStore.ts";
import { reportableObjectAt } from "../card/cardReportTarget.ts";
import { CardContextMenu } from "./CardContextMenu.tsx";

/**
 * Opens {@link CardContextMenu} when the player right-clicks a card they can
 * see, wherever it is drawn (table, hand, stack, zone viewers — some of those
 * render in portals outside the board's DOM). Mounted by the game page only
 * where reporting is offered.
 */
export function CardContextMenuHost() {
  const viewerId = usePlayerId();
  const [menu, setMenu] = useState<{ objectId: ObjectId; x: number; y: number } | null>(null);

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const id = reportableObjectAt(event.target, useGameStore.getState().gameState, viewerId);
      if (id == null) return;
      event.preventDefault();
      setMenu({ objectId: id, x: event.clientX, y: event.clientY });
    };
    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, [viewerId]);

  if (!menu) return null;
  return (
    <CardContextMenu
      objectId={menu.objectId}
      x={menu.x}
      y={menu.y}
      onClose={() => setMenu(null)}
    />
  );
}
