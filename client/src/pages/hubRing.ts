/** The hub's ring of game tiles on wide screens (from 1280 px). Sizes in px. */
export const RING_TILE = { width: 240, height: 300 };
export const PORTAL_SIZE = 300;
/** The portal's centre, from the top of the ring's box. */
export const RING_CENTER = 515;
const RX = 460;
const RY = 360;

export interface RingOffset {
  x: number;
  y: number;
}

/** Each tile's centre offset from the portal's centre: first at the top, then clockwise. */
export function ringOffsets(count: number): RingOffset[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI;
    return { x: Math.round(RX * Math.sin(angle)), y: Math.round(-RY * Math.cos(angle)) };
  });
}

/** The ring's box ends just below its lowest tile, so a short ring leaves no gap. */
export function ringHeight(ring: RingOffset[]): number {
  return RING_CENTER + Math.max(PORTAL_SIZE / 2, ...ring.map(({ y }) => y + RING_TILE.height / 2)) + 5;
}
