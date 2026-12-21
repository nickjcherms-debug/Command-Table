import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

import { ACTIVE_DECK_KEY } from "../../constants/storage";
import { discardRolledDeck, keepRolledDeck, rolledDeckAwaitingChoice } from "../../services/deckGenerator/rolledDecks";

/**
 * After a match played with a rolled deck, asks whether to keep it.
 * shortcut: the deck played is read as the active deck, which the roll dialog
 * sets; a player who switches decks mid-match sees the prompt for the new one.
 */
export function RolledDeckPrompt() {
  const { t } = useTranslation("menu");
  const navigate = useNavigate();
  const [deck] = useState(() => {
    const name = localStorage.getItem(ACTIVE_DECK_KEY);
    return name && rolledDeckAwaitingChoice(name) ? name : null;
  });
  const [state, setState] = useState<"ask" | "busy" | "kept" | "gone">("ask");
  if (!deck || state === "gone") return null;

  const keep = async (edit: boolean) => {
    setState("busy");
    await keepRolledDeck(deck);
    if (edit) navigate(`/deck-builder?deck=${encodeURIComponent(deck)}`);
    else setState("kept");
  };
  const discard = async () => {
    setState("busy");
    await discardRolledDeck(deck);
    setState("gone");
  };
  const button = "min-h-11 rounded-lg border px-4 text-sm font-semibold transition-colors disabled:opacity-50";

  return (
    <section
      aria-label={t("rolledDeck.label")}
      className="pointer-events-auto mx-auto mt-4 w-full max-w-md rounded-xl border border-ember/40 bg-rampart/95 p-4 text-left"
    >
      {state === "kept" ? (
        <p role="status" className="text-sm text-parchment">{t("rolledDeck.kept", { name: deck })}</p>
      ) : (
        <>
          <p className="text-sm text-parchment">{t("rolledDeck.question", { name: deck })}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={state === "busy"} onClick={() => void keep(false)} className={`${button} border-ember bg-ember text-abyss hover:bg-ember-soft`}>
              {t("rolledDeck.keep")}
            </button>
            <button type="button" disabled={state === "busy"} onClick={() => void keep(true)} className={`${button} border-ember/60 text-ember-text hover:border-ember`}>
              {t("rolledDeck.keepAndEdit")}
            </button>
            <button type="button" disabled={state === "busy"} onClick={() => void discard()} className={`${button} border-white/15 text-rune hover:text-parchment`}>
              {t("rolledDeck.discard")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
