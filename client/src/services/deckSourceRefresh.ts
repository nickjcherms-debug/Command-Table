import { getDeckMeta, setDeckSource, STORAGE_KEY_PREFIX, writeSavedDeckData } from "../constants/storage";
import { canonicalizeDeckNames } from "./canonicalCardNames";
import { resolveCommander } from "./commanderResolution";
import { detectAndParseDeck, parsedDeckHasCards } from "./deckParser";
import { fetchDeckFromUrl } from "./deckUrlImport";
import { withSavedDeckLibrary } from "./savedDeckTransaction";
import { attemptSavedDeckWrite } from "./savedDeckWriteFailure";

/** Outcome of pulling a linked deck from its source again. */
export type DeckSourceRefreshResult =
  | { kind: "refreshed" }
  /** The deck has no linked source (it was not imported with "Keep linked"). */
  | { kind: "noSource" }
  /** The source answered, but its list had no cards (private, emptied, moved). */
  | { kind: "noCards" }
  /** The save was refused (library busy or changed); the writer already told the player. */
  | { kind: "notSaved" };

/** Whether a saved deck is linked to an Archidekt/Moxfield source. */
export function deckSourceUrl(deckName: string): string | null {
  return getDeckMeta(deckName)?.sourceUrl ?? null;
}

/**
 * Re-pull a linked deck from the URL it was imported from and overwrite the
 * saved copy in place, keeping its name, folder, star and sleeve. This is the
 * only way a linked deck changes: nothing refreshes it in the background, so
 * edits made here stay until the player asks for the source's version.
 *
 * Network and source errors are thrown with the same messages as a URL import
 * (`IMPORT_ERROR_KEYS`), so callers can show them the same way.
 */
export async function refreshDeckFromSource(deckName: string): Promise<DeckSourceRefreshResult> {
  const url = deckSourceUrl(deckName);
  if (!url) return { kind: "noSource" };

  const content = await fetchDeckFromUrl(url);
  const deck = await resolveCommander(await canonicalizeDeckNames(detectAndParseDeck(content)));
  if (!parsedDeckHasCards(deck)) return { kind: "noCards" };

  const saved = await attemptSavedDeckWrite("import", () =>
    withSavedDeckLibrary((txn) => {
      // The card lists come from the source; the player's own settings stored
      // with the deck (format, bracket, combo declaration) are kept.
      const kept = keptDeckSettings(deckName);
      writeSavedDeckData(txn, deckName, JSON.stringify({ ...deck, ...kept }));
      setDeckSource(txn, deckName, url);
    }),
  );
  return saved.ok ? { kind: "refreshed" } : { kind: "notSaved" };
}

/** Player-set fields stored beside a saved deck's card lists. */
const KEPT_DECK_FIELDS = ["format", "bracket", "combo_declaration", "organizer"] as const;

function keptDeckSettings(deckName: string): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFIX + deckName);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed === null || typeof parsed !== "object") return {};
    const record = parsed as Record<string, unknown>;
    return Object.fromEntries(
      KEPT_DECK_FIELDS.filter((key) => record[key] !== undefined).map((key) => [key, record[key]]),
    );
  } catch {
    return {};
  }
}
