import type { DeckLabelColor } from "../../services/deckOrganizer";

/** Label pill colors, as full literals so Tailwind keeps them. */
export const LABEL_COLOR_CLASSES: Record<DeckLabelColor, string> = {
  red: "bg-red-500 text-white",
  orange: "bg-orange-500 text-black",
  yellow: "bg-yellow-300 text-black",
  green: "bg-green-600 text-white",
  blue: "bg-blue-600 text-white",
  purple: "bg-purple-600 text-white",
};
