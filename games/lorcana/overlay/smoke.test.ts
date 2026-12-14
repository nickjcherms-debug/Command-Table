// The engine's own AI plays itself to a lore win (CR 1.11.3) on several seeds,
// through the same entry point the browser bundle exposes.
import { expect, it } from "bun:test";

(globalThis as Record<string, unknown>).__LORCANA_COMMIT__ = "test";
const { playBotMatch } = await import("./entry");

it("AI-vs-AI matches end with a player at 20 lore", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const result = playBotMatch({ seed });
    expect(result.reason).toBe("finished");
    expect(Math.max(...result.lore)).toBeGreaterThanOrEqual(20);
    expect(result.errors).toEqual([]);
  }
}, 300_000);
