import { useState } from "react";
import { useTranslation } from "react-i18next";

import { deleteGameDeck, loadGameDecks, saveGameDeck, type SavedGameDeck } from "../../../services/gameDecks";
import type { DeckCheckResult } from "./types";

/**
 * The saved decks for one game, and a form to import a new one: paste a
 * decklist, the engine checks it, and it is saved with that verdict. Saved
 * decks back up with the member's other data; only legal ones are offered
 * for matches.
 */
export function DeckShelf({
  game,
  check,
  placeholder,
  onChange,
  currentText,
  onUse,
  className = "",
}: {
  game: string;
  check: (text: string) => Promise<DeckCheckResult>;
  /** What a decklist looks like for this game. */
  placeholder: string;
  onChange: (decks: SavedGameDeck[]) => void;
  /** For games with their own builder: the decklist open in it, offered as "Save the deck in the builder". */
  currentText?: () => string;
  /** For games with their own builder: loads a saved deck back into it. */
  onUse?: (deck: SavedGameDeck) => void;
  className?: string;
}) {
  const { t } = useTranslation("decks");
  const [decks, setDecks] = useState(() => loadGameDecks(game));
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DeckCheckResult | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const update = (next: SavedGameDeck[]) => {
    setDecks(next);
    onChange(next);
  };

  const importDeck = async (list: string, fromPaste: boolean) => {
    if (!list.trim()) return;
    setBusy(true);
    setFailed(null);
    try {
      const verdict = await check(list);
      setResult(verdict);
      const deckName = name.trim() || verdict.name || t("untitled");
      update(saveGameDeck({ id: crypto.randomUUID(), game, name: deckName.slice(0, 80), text: list, legal: verdict.ok }));
      if (verdict.ok) {
        setName("");
        if (fromPaste) setText("");
      }
    } catch (reason) {
      setFailed(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (deck: SavedGameDeck) => {
    await navigator.clipboard?.writeText(deck.text);
    setCopied(deck.id);
  };

  return (
    <section aria-labelledby={`decks-${game}-h`} className={`flex flex-col gap-3 rounded border p-3 ${className}`}>
      <h2 id={`decks-${game}-h`} className="font-bold">{t("title")}</h2>
      {decks.length === 0 ? (
        <p className="text-sm opacity-70">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {decks.map((deck) => (
            <li key={deck.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{deck.name}</span>
              <span className={`rounded px-1.5 text-xs ${deck.legal ? "bg-emerald-800 text-emerald-50" : "bg-red-900 text-red-50"}`}>
                {t(deck.legal ? "legal" : "notLegal")}
              </span>
              {onUse && (
                <button
                  type="button"
                  aria-label={t("useNamed", { name: deck.name })}
                  onClick={() => onUse(deck)}
                  className="min-h-9 rounded border border-current/40 px-2 text-xs"
                >
                  {t("use")}
                </button>
              )}
              <button type="button" onClick={() => void copy(deck)} className="min-h-9 rounded border border-current/40 px-2 text-xs">
                {t(copied === deck.id ? "copied" : "copy")}
              </button>
              <button
                type="button"
                aria-label={t("deleteNamed", { name: deck.name })}
                onClick={() => update(deleteGameDeck(game, deck.id))}
                className="min-h-9 rounded border border-current/40 px-2 text-xs"
              >
                {t("delete")}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void importDeck(text, true);
        }}
      >
        <h3 className="text-sm font-semibold">{t("import")}</h3>
        <input aria-label={t("name")} placeholder={t("name")} value={name} onChange={(event) => setName(event.target.value)} className="min-h-10 rounded border border-current/40 bg-black/30 px-2 text-sm" />
        {currentText && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void importDeck(currentText(), false)}
            className="min-h-11 self-start rounded border-2 border-current px-4 font-semibold disabled:opacity-40"
          >
            {t("saveCurrent")}
          </button>
        )}
        <textarea
          aria-label={t("list")}
          placeholder={placeholder}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={6}
          className="rounded border border-current/40 bg-black/30 p-2 font-mono text-xs"
        />
        <button type="submit" disabled={busy || !text.trim()} className="min-h-11 self-start rounded border-2 border-current px-4 font-semibold disabled:opacity-40">
          {t(busy ? "checking" : "checkSave")}
        </button>
      </form>

      {failed && <p role="alert" className="text-sm text-red-300">{t("failed", { reason: failed })}</p>}
      {result && (
        <div role="status" className="text-sm">
          <p>{result.ok ? t("savedLegal", { cards: result.cards }) : t("savedNotLegal", { cards: result.cards })}</p>
          {result.errors.length > 0 && (
            <ul className="list-disc pl-5 text-red-300">
              {result.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          )}
          {(result.unimplemented?.length ?? 0) > 0 && <p className="opacity-80">{t("unimplemented", { cards: result.unimplemented!.join(", ") })}</p>}
        </div>
      )}
    </section>
  );
}
