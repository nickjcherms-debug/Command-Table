import type { TFunction } from "i18next";

import { captureSavedDeck } from "../../constants/storage";
import type { DeckEntry } from "../../hooks/useDecks";
import { savePreconDeck } from "../../services/preconDecks";
import { attemptSavedDeckWrite, notifySavedDeckChanged } from "../../services/savedDeckWriteFailure";

/**
 * Asks for a name and copies a preconstructed deck into the player's own, asking
 * before it replaces one. Returns the saved name, or null when nothing was saved.
 * `mayAskAgain` says whether the surface that started this is still there to ask
 * once more when the name was taken while the save waited.
 */
export async function promptToSavePrecon(deck: DeckEntry, t: TFunction<["menu", "common"]>, mayAskAgain: () => boolean): Promise<string | null> {
  const chosen = prompt(t("precon.savePrompt"), `${deck.name} (${deck.code})`);
  if (!chosen) return null;
  // Captured at this same confirm click: what "replace" below must still find to proceed.
  const existing = captureSavedDeck(chosen);
  if (existing.raw !== null && !confirm(t("precon.overwriteConfirm", { name: chosen }))) return null;
  let saved = await attemptSavedDeckWrite("save", () =>
    savePreconDeck(chosen, deck, existing.raw !== null ? { type: "replace", expected: existing } : { type: "keep" }),
  );
  if (saved.ok && saved.value === "kept-existing") {
    // The name was claimed, or its content changed, while this save waited.
    if (!mayAskAgain()) return null;
    if (!confirm(t("precon.overwriteConfirm", { name: chosen }))) return null;
    const reconfirmed = captureSavedDeck(chosen);
    saved = await attemptSavedDeckWrite("save", () =>
      savePreconDeck(chosen, deck, reconfirmed.raw !== null ? { type: "replace", expected: reconfirmed } : { type: "keep" }),
    );
    if (saved.ok && saved.value === "kept-existing") {
      // The name changed again during the re-confirmed save — the user's second confirm no
      // longer matches what's stored, so this import must not silently claim success.
      notifySavedDeckChanged("save");
      return null;
    }
  }
  return saved.ok ? chosen : null;
}
