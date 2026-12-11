import i18n from "../../i18n";
import { refreshDeckFromSource } from "../../services/deckSourceRefresh";
import { IMPORT_ERROR_KEYS } from "../../services/deckUrlImport";
import { useAppNotificationStore } from "../../stores/appToastStore";

/**
 * "Refresh from source" on a linked deck's menu: pull it again from Archidekt
 * or Moxfield and tell the player how it went.
 */
export async function refreshLinkedDeck(deckName: string): Promise<void> {
  const { showNotification } = useAppNotificationStore.getState();
  const t = i18n.getFixedT(null, "menu");
  try {
    const result = await refreshDeckFromSource(deckName);
    if (result.kind === "refreshed") {
      showNotification({
        title: t("deckTile.refreshedTitle"),
        description: t("deckTile.refreshedDescription", { name: deckName }),
      });
    } else if (result.kind === "noCards") {
      showNotification({ title: t("deckTile.refreshFailedTitle"), description: t("deckTile.refreshEmpty") });
    }
  } catch (error) {
    const raw = error instanceof Error ? error.message : undefined;
    const key = Object.values(IMPORT_ERROR_KEYS).find((k) => k === raw);
    showNotification({
      title: t("deckTile.refreshFailedTitle"),
      description: key ? t(key) : raw ?? t("importDeck.errorGeneric"),
    });
  }
}
