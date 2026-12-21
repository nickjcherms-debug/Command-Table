import { describe, expect, it } from "vitest";

import { PORTAL_SIZE, RING_HEIGHT, RING_TILE, ringOffsets } from "../hubRing";

const tiles = ringOffsets(7);

describe("hub ring", () => {
  it("never overlaps two tiles", () => {
    for (let a = 0; a < tiles.length; a++) {
      for (let b = a + 1; b < tiles.length; b++) {
        const apart = Math.abs(tiles[a]!.x - tiles[b]!.x) >= RING_TILE.width || Math.abs(tiles[a]!.y - tiles[b]!.y) >= RING_TILE.height;
        expect(apart, `tiles ${a} and ${b}`).toBe(true);
      }
    }
  });

  it("keeps every tile off the portal and inside the ring's box", () => {
    for (const { x, y } of tiles) {
      const nearestX = Math.max(Math.abs(x) - RING_TILE.width / 2, 0);
      const nearestY = Math.max(Math.abs(y) - RING_TILE.height / 2, 0);
      expect(Math.hypot(nearestX, nearestY)).toBeGreaterThan(PORTAL_SIZE / 2);
      expect(Math.abs(y) + RING_TILE.height / 2).toBeLessThanOrEqual(RING_HEIGHT / 2);
    }
  });

  it("fits a 1280 px screen with the page's padding", () => {
    const widest = Math.max(...tiles.map(({ x }) => Math.abs(x))) * 2 + RING_TILE.width;
    expect(widest).toBeLessThanOrEqual(1280 - 64);
  });
});
