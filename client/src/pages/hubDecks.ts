import { getDeckMeta, listSavedDeckNames } from "../constants/storage";
import { getDeckFeedOrigin } from "../services/feedService";

/** The hub's "Your decks": the member's own saved Magic decks (not starter or feed decks), most recently played (else added) first. */
export function newestDecks(limit: number): { name: string; at: number }[] {
  return listSavedDeckNames()
    .filter((name) => getDeckFeedOrigin(name) == null)
    .map((name) => {
      const meta = getDeckMeta(name);
      return { name, at: meta?.lastPlayedAt ?? meta?.addedAt ?? 0 };
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}
