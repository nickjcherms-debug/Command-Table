/**
 * Custom section icons (the illustrated "grimoire" set: gold leaf over arcane
 * violet, sources in `client/design/icons/`) for the app-shell navigation — top
 * bar + tab bar. An <img> can't inherit currentColor, so callers carry the
 * active/idle state via opacity (the label supplies the color cue).
 */
interface NavIconProps {
  className?: string;
}

function sectionIcon(file: string, label: string) {
  function SectionIcon({ className }: NavIconProps) {
    return (
      <img
        src={`/icons/sections/${file}.png`}
        alt=""
        aria-hidden="true"
        draggable={false}
        className={className ?? "h-7 w-7"}
      />
    );
  }
  SectionIcon.displayName = `SectionIcon(${label})`;
  return SectionIcon;
}

export const HomeIcon = sectionIcon("home", "Home");
export const PlayNavIcon = sectionIcon("play", "Play");
export const OnlineNavIcon = sectionIcon("online", "Online");
export const DraftNavIcon = sectionIcon("draft", "Draft");
export const DecksNavIcon = sectionIcon("decks", "Decks");
export const TournamentNavIcon = sectionIcon("tournament", "Tournaments");
export const WhatsNewNavIcon = sectionIcon("whats-new", "What's New");
export const SettingsNavIcon = sectionIcon("settings", "Settings");
