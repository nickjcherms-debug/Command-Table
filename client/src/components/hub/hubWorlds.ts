import type { EmblemGame } from "../brand/Emblems";

export interface World {
  key: EmblemGame;
  name: string; // proper noun, not translated
  status: "openNow" | "preview" | "nextUp" | "planned";
  /** The game's own colour: the tile's top band and heading. */
  accent: string;
  /** Not ready for visitors: only the owner and admins see its tile. Its page still opens by address. */
  hidden?: true;
}

/** Ring order: Magic at the top, then clockwise. */
export const WORLDS: World[] = [
  { key: "mtg", name: "Magic: The Gathering", status: "openNow", accent: "#e0c27a" },
  { key: "lorcana", name: "Disney Lorcana", status: "preview", accent: "#f3d993" },
  { key: "onepiece", name: "One Piece", status: "preview", accent: "#ffb59e", hidden: true },
  { key: "digimon", name: "DIGIMON_", status: "openNow", accent: "#39ff88" },
  { key: "fab", name: "Flesh and Blood", status: "preview", accent: "#ff8a7f", hidden: true },
  { key: "swu", name: "Star Wars: Unlimited", status: "preview", accent: "#8fd6ff", hidden: true },
  { key: "gundam", name: "Gundam Card Game", status: "preview", accent: "#f5c518", hidden: true },
];

/** The games every visitor sees. */
export const PUBLIC_WORLDS = WORLDS.filter((world) => !world.hidden);
