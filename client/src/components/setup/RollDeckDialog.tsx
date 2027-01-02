import { useState } from "react";
import { useTranslation } from "react-i18next";

import { rollDeck, type RollResult, type TargetBracket } from "../../services/deckGenerator";
import { saveRolledDeck } from "../../services/deckGenerator/rolledDecks";
import { BRACKET_LABEL } from "../../types/bracket";
import { GeneratedDeckSummary } from "../deck-builder/GeneratedDeckSummary";
import { ModalPanelShell } from "../ui/ModalPanelShell";

const BRACKETS: TargetBracket[] = [1, 2, 3, 4];

type State =
  | { kind: "idle" }
  | { kind: "rolling" }
  | { kind: "failed"; reason: "roll" | "save"; retry: () => void }
  | { kind: "rolled"; result: RollResult }
  | { kind: "saving"; result: RollResult };

/** Rolls a random Commander deck for a chosen bracket and, if the player likes it, saves and selects it. */
export function RollDeckDialog({
  open,
  onClose,
  onPlay,
  roll = rollDeck,
}: {
  open: boolean;
  onClose: () => void;
  /** Called with the saved deck's name once the player chooses to play it. */
  onPlay: (deckName: string) => void;
  roll?: (target: TargetBracket) => Promise<RollResult>;
}) {
  const { t } = useTranslation("menu");
  const [bracket, setBracket] = useState<TargetBracket>(3);
  const [state, setState] = useState<State>({ kind: "idle" });

  const doRoll = async () => {
    setState({ kind: "rolling" });
    try {
      setState({ kind: "rolled", result: await roll(bracket) });
    } catch {
      setState({ kind: "failed", reason: "roll", retry: () => void doRoll() });
    }
  };
  const play = async (result: RollResult) => {
    setState({ kind: "saving", result });
    let name: string;
    try {
      name = await saveRolledDeck(result.deck);
    } catch {
      setState({ kind: "failed", reason: "save", retry: () => void play(result) });
      return;
    }
    // The dialog stays mounted while closed; start fresh next time it opens.
    setState({ kind: "idle" });
    onPlay(name);
  };

  const shown = state.kind === "rolled" || state.kind === "saving" ? state.result : null;
  const busy = state.kind === "rolling" || state.kind === "saving";
  const total = shown ? 1 + shown.deck.cards.reduce((sum, card) => sum + card.count, 0) : 0;
  const primary = "min-h-11 rounded-lg border border-ember bg-ember px-4 text-sm font-semibold text-abyss transition-colors hover:bg-ember-soft disabled:opacity-50";
  const secondary = "min-h-11 rounded-lg border border-ember/50 px-4 text-sm font-semibold text-ember-text transition-colors hover:border-ember disabled:opacity-50";

  return (
    <ModalPanelShell open={open} title={t("rollDeck.title")} subtitle={t("rollDeck.subtitle")} onClose={onClose} maxWidthClassName="max-w-lg">
      <div className="flex flex-col gap-4 p-5 text-parchment">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-rune">{t("rollDeck.bracket")}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {BRACKETS.map((value) => (
              <label
                key={value}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${bracket === value ? "border-ember bg-arcane-deep text-ember-text" : "border-rampart-edge text-rune"}`}
              >
                <input type="radio" name="roll-bracket" className="accent-ember" checked={bracket === value} disabled={busy} onChange={() => setBracket(value)} />
                {value} · {BRACKET_LABEL[value]}
              </label>
            ))}
          </div>
        </fieldset>

        {shown && (
          <div className="rounded-lg border border-rampart-edge bg-abyss/60 p-3" aria-live="polite">
            <p className="font-display text-lg text-ember-text">{shown.deck.commander}</p>
            <p className="text-sm text-rune">
              {t("rollDeck.cards", { count: total })} ·{" "}
              {shown.tier === null ? t("rollDeck.notChecked") : t("rollDeck.checked", { bracket: shown.tier })}
            </p>
            <GeneratedDeckSummary result={shown} />
          </div>
        )}
        {state.kind === "failed" && (
          <p role="alert" className="text-sm text-amber-200">{t(state.reason === "save" ? "rollDeck.saveFailed" : "rollDeck.failed")}</p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          {state.kind === "failed" ? (
            <button type="button" className={primary} onClick={state.retry}>{t("rollDeck.retry")}</button>
          ) : shown ? (
            <>
              <button type="button" className={secondary} disabled={busy} onClick={() => void doRoll()}>{t("rollDeck.again")}</button>
              <button type="button" className={primary} disabled={busy} onClick={() => void play(shown)}>{t("rollDeck.play")}</button>
            </>
          ) : (
            <button type="button" className={primary} disabled={busy} onClick={() => void doRoll()}>
              {state.kind === "rolling" ? t("rollDeck.rolling") : t("rollDeck.roll")}
            </button>
          )}
        </div>
      </div>
    </ModalPanelShell>
  );
}
