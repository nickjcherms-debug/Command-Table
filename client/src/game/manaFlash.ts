import type { GameEvent } from "../adapter/types";
import { findCardElement, pulseCard } from "../components/animation/cardPulse";

const MANA_FLASH_COLOR = "#ddb042";

/** CR 605.3b: mana abilities don't use the stack, so their activations are
 *  non-visual animation steps (no queued delay). The source still gets a brief
 *  flash out-of-band, the same way dice rolls bypass the queue. */
export function flashManaActivations(events: GameEvent[]): void {
  for (const event of events) {
    if (event.type === "AbilityActivated" && event.data.kind === "Mana") {
      pulseCard(findCardElement(event.data.source_id), MANA_FLASH_COLOR, 320);
    }
  }
}
