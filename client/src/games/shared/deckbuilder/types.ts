/**
 * The shared Archidekt-style deck builder used by the hub games. Each game maps
 * its own cards into these shapes; the builder only displays them and reports
 * clicks, so every rule (copy limits, legality, categories) stays with the game.
 */

/** Colors the builder paints with, so each game keeps its own look. */
export interface BuilderTheme {
  /** Page background. */
  bg: string;
  /** Panels and columns. */
  panel: string;
  /** Borders and quiet lines. */
  border: string;
  /** Headings, highlights and the main buttons. */
  accent: string;
  /** Text on the accent color. */
  onAccent: string;
  text: string;
  muted: string;
  /** Heading font class, e.g. "font-display". */
  headingFont: string;
}

/** One card as the builder shows it. */
export interface BuilderCard {
  id: string;
  name: string;
  image: string | null;
  /** The printed type line. */
  typeText: string;
  /** Rules text, plain. */
  text: string;
  /** A short stats line, e.g. "Cost 2 · Power 4 · Defense 3". */
  stats: string;
  /** A small colored mark on the card (pitch, ink, color), or null. */
  mark: { color: string; label: string } | null;
  /** False when the engine has no rules for this card yet. */
  playable: boolean;
}

/** One card in the deck, with its count. */
export interface DeckRow {
  card: BuilderCard;
  count: number;
  /** Whether "+" may add another copy (the game's copy limit). */
  canAdd: boolean;
}

/** A column of the stacks view (Archidekt's categories). */
export interface DeckGroup {
  key: string;
  title: string;
  rows: DeckRow[];
}

/** The deck's check, as the game's engine reports it. */
export interface BuilderCheck {
  valid: boolean;
  /** Short lines, one per problem. */
  problems: string[];
}
