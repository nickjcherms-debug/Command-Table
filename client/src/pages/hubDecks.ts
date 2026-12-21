import { getDeckMeta, listSavedDeckNames } from "../constants/storage";

/** The hub's "Your decks": saved Magic decks, most recently played (else added) first. */
export function newestDecks(limit: number): { name: string; at: number }[] {
  return listSavedDeckNames()
    .map((name) => {
      const meta = getDeckMeta(name);
      return { name, at: meta?.lastPlayedAt ?? meta?.addedAt ?? 0 };
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}
