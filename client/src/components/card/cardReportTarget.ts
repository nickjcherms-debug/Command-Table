import type { GameState, ObjectId, PlayerId } from "../../adapter/types.ts";
import { isObjectReportableToViewer } from "../../viewmodel/gameStateView.ts";

/**
 * The reportable card under a DOM event target, or null. Cards on the table,
 * in hand, on the stack and in zone viewers carry `data-object-id`; a card the
 * viewer cannot see (a face-down card, an opponent's hand) is not reportable,
 * so the engine's visibility flag decides, through the same helper the report
 * picker uses.
 */
export function reportableObjectAt(
  target: EventTarget | null,
  gameState: GameState | null,
  viewerId: PlayerId,
): ObjectId | null {
  if (!(target instanceof Element) || gameState == null) return null;
  const raw = target.closest<HTMLElement>("[data-object-id]")?.dataset.objectId;
  if (raw == null) return null;
  const id = Number(raw);
  if (!Number.isSafeInteger(id)) return null;
  const obj = gameState.objects[id];
  if (obj == null || !isObjectReportableToViewer(gameState, obj, viewerId)) return null;
  return id;
}
