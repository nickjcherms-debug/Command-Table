import { type HubTableLayout, usePreferencesStore } from "../../stores/preferencesStore.ts";

/**
 * The table layout the hub games (Digimon, Lorcana, One Piece) show, and a
 * toggle between the Arcana layout and the original ("classic") table. The
 * same preference is set from Settings › Visual.
 */
export function useHubTableLayout(): { layout: HubTableLayout; arcana: boolean; toggle: () => void } {
  const layout = usePreferencesStore((s) => s.hubTableLayout);
  const setLayout = usePreferencesStore((s) => s.setHubTableLayout);
  return {
    layout,
    arcana: layout === "arcana",
    toggle: () => setLayout(layout === "arcana" ? "classic" : "arcana"),
  };
}
