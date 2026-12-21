import {
  captureSavedDeck,
  deleteDeck,
  getDeckMeta,
  listSavedDeckNames,
  setDeckRolled,
  stampDeckMeta,
  writeSavedDeckData,
} from "../../constants/storage";
import { withSavedDeckLibrary } from "../savedDeckTransaction";
import { rolledToParsedDeck, type RolledDeck } from "./build";

/** Saves a rolled deck to the player's decks, marked as rolled, and returns its name. */
export function saveRolledDeck(deck: RolledDeck): Promise<string> {
  return withSavedDeckLibrary((txn) => {
    const taken = new Set(listSavedDeckNames());
    const base = `Rolled · ${deck.commander}`;
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
    writeSavedDeckData(txn, name, JSON.stringify(rolledToParsedDeck(deck)));
    stampDeckMeta(txn, name);
    setDeckRolled(txn, name, true);
    return name;
  });
}

/** Whether `name` is a rolled deck the player has not yet kept or discarded. */
export function rolledDeckAwaitingChoice(name: string): boolean {
  return getDeckMeta(name)?.rolled === true;
}

export function keepRolledDeck(name: string): Promise<void> {
  return withSavedDeckLibrary((txn) => setDeckRolled(txn, name, false));
}

/** Deletes a rolled deck; does nothing once the player has kept it. */
export function discardRolledDeck(name: string): Promise<void> {
  return withSavedDeckLibrary((txn) => {
    if (getDeckMeta(name)?.rolled !== true) return;
    const snapshot = captureSavedDeck(name);
    if (snapshot.raw !== null) deleteDeck(txn, snapshot);
  });
}
