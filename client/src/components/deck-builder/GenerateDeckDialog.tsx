import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  commanderNames as loadCommanderNames,
  generateCommander as pickCommanderName,
  generateDeck,
  UnknownCommanderError,
  type DeckStyle,
  type GenerateOptions,
  type RollResult,
  type RolledDeck,
  type TargetBracket,
} from "../../services/deckGenerator";
import { addRecentDeck, clearRecentDecks, loadRecentDecks, removeRecentDeck, type RecentDeck } from "../../services/deckGenerator/recentDecks";
import { saveGeneratedDeck } from "../../services/deckGenerator/rolledDecks";
import { BRACKET_LABEL } from "../../types/bracket";
import { ModalPanelShell } from "../ui/ModalPanelShell";
import { GeneratedDeckSummary } from "./GeneratedDeckSummary";

const BRACKETS: TargetBracket[] = [1, 2, 3, 4];
const STYLES: DeckStyle[] = ["budget", "casual", "optimized"];

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "failed"; retry: () => void }
  | { kind: "unknownCommander"; name: string }
  | { kind: "done"; result: RollResult };

/**
 * The Magic deck builder's generator: a theme prompt, deck type, bracket and
 * optional commander (or one picked for the theme) build a 100-card Commander
 * deck, which opens in the builder once saved. Recent decks can be reopened.
 */
export function GenerateDeckDialog({
  open,
  onClose,
  onOpenDeck,
  generate = generateDeck,
  generateCommander = pickCommanderName,
  commanderNames = loadCommanderNames,
  save = saveGeneratedDeck,
}: {
  open: boolean;
  onClose: () => void;
  /** Loads a saved deck, by name, into the builder. */
  onOpenDeck: (name: string) => void;
  generate?: (options: GenerateOptions) => Promise<RollResult>;
  generateCommander?: (options: Omit<GenerateOptions, "commander">) => Promise<string | null>;
  commanderNames?: () => Promise<string[]>;
  save?: (deck: RolledDeck) => Promise<string>;
}) {
  const { t } = useTranslation("deck-builder");
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState<DeckStyle>("casual");
  const [target, setTarget] = useState<TargetBracket>(3);
  const [commander, setCommander] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const [recent, setRecent] = useState(loadRecentDecks);
  const [state, setState] = useState<State>({ kind: "idle" });

  useEffect(() => {
    if (!open || names.length) return;
    // Suggestions only: without them the field still takes any name.
    commanderNames().then(setNames, () => {});
  }, [open, names.length, commanderNames]);

  const busy = state.kind === "busy";

  const run = async (task: () => Promise<void>) => {
    setState({ kind: "busy" });
    try {
      await task();
    } catch (error) {
      setState(
        error instanceof UnknownCommanderError
          ? { kind: "unknownCommander", name: commander.trim() }
          : { kind: "failed", retry: () => void run(task) },
      );
    }
  };

  const doGenerate = () =>
    run(async () => {
      const result = await generate({ target, prompt, style, commander: commander.trim() });
      setRecent(addRecentDeck({ at: Date.now(), prompt, style, target, tier: result.tier, deck: result.deck }));
      setState({ kind: "done", result });
    });

  const doCommander = () =>
    run(async () => {
      const name = await generateCommander({ target, prompt, style });
      if (name) setCommander(name);
      setState({ kind: "idle" });
    });

  const openDeck = (deck: RolledDeck) =>
    run(async () => {
      const name = await save(deck);
      setState({ kind: "idle" });
      onOpenDeck(name);
      onClose();
    });

  const shown = state.kind === "done" ? state.result : null;
  const total = (deck: RolledDeck) => 1 + deck.cards.reduce((sum, card) => sum + card.count, 0);
  const primary = "min-h-11 rounded-lg border border-ember bg-ember px-4 text-sm font-semibold text-abyss transition-colors hover:bg-ember-soft disabled:opacity-50";
  const secondary = "min-h-11 rounded-lg border border-ember/50 px-4 text-sm font-semibold text-ember-text transition-colors hover:border-ember disabled:opacity-50";
  const choice = (selected: boolean) =>
    `flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${selected ? "border-ember bg-arcane-deep text-ember-text" : "border-rampart-edge text-rune"}`;
  const field = "min-h-11 w-full rounded-lg border border-rampart-edge bg-abyss/60 px-3 text-sm text-parchment placeholder:text-rune/70 focus:border-ember focus:outline-none";

  return (
    <ModalPanelShell open={open} title={t("generator.title")} subtitle={t("generator.subtitle")} onClose={onClose} maxWidthClassName="max-w-xl">
      <div className="flex flex-col gap-4 p-5 text-parchment">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-rune">
          {t("generator.theme")}
          <input type="text" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={t("generator.themePlaceholder")} disabled={busy} className={field} />
        </label>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-rune">{t("generator.deckType")}</legend>
          <div className="grid grid-cols-3 gap-2">
            {STYLES.map((value) => (
              <label key={value} className={choice(style === value)}>
                <input type="radio" name="generator-style" className="accent-ember" checked={style === value} disabled={busy} onChange={() => setStyle(value)} />
                {t(`generator.style.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-rune">{t("generator.bracket")}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {BRACKETS.map((value) => (
              <label key={value} className={choice(target === value)}>
                <input type="radio" name="generator-bracket" className="accent-ember" checked={target === value} disabled={busy} onChange={() => setTarget(value)} />
                {value} · {BRACKET_LABEL[value]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="generator-commander" className="text-sm font-semibold text-rune">{t("generator.commander")}</label>
          <div className="flex flex-wrap gap-2">
            <input
              id="generator-commander"
              list="generator-commanders"
              value={commander}
              onChange={(event) => setCommander(event.target.value)}
              placeholder={t("generator.commanderPlaceholder")}
              disabled={busy}
              className={`${field} min-w-0 flex-1`}
            />
            <datalist id="generator-commanders">
              {names.map((name) => <option key={name} value={name} />)}
            </datalist>
            <button type="button" className={secondary} disabled={busy} onClick={() => void doCommander()}>{t("generator.generateCommander")}</button>
          </div>
        </div>

        {shown && (
          <div role="status" className="rounded-lg border border-rampart-edge bg-abyss/60 p-3">
            <p className="font-display text-lg text-ember-text">{shown.deck.commander}</p>
            <p className="text-sm text-rune">
              {t("generator.cards", { count: total(shown.deck) })} ·{" "}
              {shown.tier === null ? t("generator.notChecked") : t("generator.checked", { bracket: shown.tier })}
            </p>
            <GeneratedDeckSummary result={shown} />
          </div>
        )}
        {state.kind === "failed" && <p role="alert" className="text-sm text-amber-200">{t("generator.failed")}</p>}
        {state.kind === "unknownCommander" && (
          <p role="alert" className="text-sm text-amber-200">{t("generator.unknownCommander", { name: state.name })}</p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          {state.kind === "failed" ? (
            <button type="button" className={primary} onClick={state.retry}>{t("generator.retry")}</button>
          ) : (
            <>
              <button type="button" className={shown ? secondary : primary} disabled={busy} onClick={() => void doGenerate()}>
                {busy ? t("generator.working") : t(shown ? "generator.again" : "generator.generate")}
              </button>
              {shown && (
                <button type="button" className={primary} disabled={busy} onClick={() => void openDeck(shown.deck)}>{t("generator.open")}</button>
              )}
            </>
          )}
        </div>

        {recent.length > 0 && (
          <section aria-labelledby="generator-recent" className="border-t border-rampart-edge pt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 id="generator-recent" className="text-sm font-semibold text-rune">{t("generator.recent")}</h3>
              <button type="button" onClick={() => setRecent(clearRecentDecks())} className="min-h-9 px-2 text-xs text-rune hover:text-ember-text hover:underline">
                {t("generator.clearRecent")}
              </button>
            </div>
            <ul aria-label={t("generator.recent")} className="flex max-h-56 flex-col gap-1 overflow-y-auto">
              {recent.map((entry: RecentDeck) => (
                <li key={entry.at} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {entry.deck.commander}
                    <span className="text-rune">
                      {" · "}{t(`generator.style.${entry.style}`)} · {entry.target}{entry.prompt ? ` · “${entry.prompt}”` : ""}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={t("generator.openNamed", { name: entry.deck.commander })}
                    disabled={busy}
                    onClick={() => void openDeck(entry.deck)}
                    className="min-h-9 shrink-0 rounded border border-ember/40 px-2 text-xs text-ember-text hover:bg-ember/10 disabled:opacity-50"
                  >
                    {t("generator.openShort")}
                  </button>
                  <button
                    type="button"
                    aria-label={t("generator.removeNamed", { name: entry.deck.commander })}
                    onClick={() => setRecent(removeRecentDeck(entry.at))}
                    className="min-h-9 min-w-9 shrink-0 rounded text-rune hover:bg-red-900/40 hover:text-white"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </ModalPanelShell>
  );
}
