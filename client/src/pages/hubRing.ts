/** The hub's ring of game tiles on wide screens (from 1280 px). Sizes in px. */
export const RING_TILE = { width: 240, height: 300 };
export const PORTAL_SIZE = 300;
export const RING_HEIGHT = 1030;
const RX = 460;
const RY = 360;

/** Each tile's centre offset from the portal's centre: first at the top, then clockwise. */
export function ringOffsets(count: number): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI;
    return { x: Math.round(RX * Math.sin(angle)), y: Math.round(-RY * Math.cos(angle)) };
  });
}
