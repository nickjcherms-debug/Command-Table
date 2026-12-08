import { pulseCard } from "../../components/animation/cardPulse.ts";
import { hexToRgb } from "../../components/animation/particleEffects.ts";
import type { Choreography } from "../presenters/types.ts";

const ACTIVATION_COLOR = "#38bdf8";
const LOYALTY_COLOR = "#a78bfa";
const LOYALTY_COST_COLOR = "#f87171";

/** CR 602.2 + CR 606.4: a non-mana activated ability (loyalty abilities
 *  included) lights up its source as it goes on the stack. A loyalty ability
 *  paid by removing counters shows the cost as a falling number; added loyalty
 *  is shown by its own CounterAdded step. Mana abilities are non-visual steps
 *  and flash out-of-band (`flashManaActivations`). */
export const presentAbilityActivated: Choreography = (effect, context) => {
  const { event } = effect;
  if (event.type !== "AbilityActivated") return;
  const { classic, vfxQuality } = context;
  const { source_id, kind, loyalty_counters_removed } = event.data;
  const loyalty = kind === "Loyalty";
  const color = loyalty ? LOYALTY_COLOR : ACTIVATION_COLOR;
  pulseCard(classic.cardElement(source_id), color);
  const pos = classic.objectPosition(source_id);
  if (!pos || vfxQuality === "minimal") return;
  classic.particles.summonBurst(pos.x, pos.y, hexToRgb(color));
  if (loyalty && loyalty_counters_removed) {
    classic.spawnFloat(pos, -loyalty_counters_removed, LOYALTY_COST_COLOR);
  }
};
