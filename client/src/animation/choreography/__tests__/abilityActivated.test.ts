import { describe, expect, it, vi } from "vitest";

import type { Choreography } from "../../presenters/types.ts";
import type { StepEffect } from "../../types.ts";
import { stepLandings } from "../../stepLandings.ts";
import { presentAbilityActivated } from "../abilityActivated.ts";

function context() {
  const classic = {
    cardElement: vi.fn(() => null),
    objectPosition: vi.fn(() => ({ x: 10, y: 20 })),
    particles: { summonBurst: vi.fn() },
    spawnFloat: vi.fn(),
  };
  return { classic, ctx: { classic, vfxQuality: "full", landings: stepLandings([]) } as unknown as Parameters<Choreography>[1] };
}

const activation = (data: Record<string, unknown>) =>
  ({ event: { type: "AbilityActivated", data: { player_id: 0, source_id: 7, ...data } }, duration: 400 }) as unknown as StepEffect;

describe("presentAbilityActivated", () => {
  it("bursts from the source of a normal activation without a loyalty number", () => {
    const { classic, ctx } = context();
    presentAbilityActivated(activation({ kind: "Normal" }), ctx);
    expect(classic.particles.summonBurst).toHaveBeenCalledOnce();
    expect(classic.spawnFloat).not.toHaveBeenCalled();
  });

  it("shows the loyalty removed by a minus ability", () => {
    const { classic, ctx } = context();
    presentAbilityActivated(activation({ kind: "Loyalty", loyalty_counters_removed: 3 }), ctx);
    expect(classic.spawnFloat).toHaveBeenCalledWith({ x: 10, y: 20 }, -3, expect.any(String));
  });
});
