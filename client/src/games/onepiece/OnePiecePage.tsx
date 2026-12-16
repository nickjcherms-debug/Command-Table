import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";

import { loadHubDecks, type SavedHubDeck } from "../../services/hubDecks";
import { HintLayer } from "../shared/tutorial/Hints";
import { hintsOn, loadProgress, saveProgress, type TutorialProgress } from "../shared/tutorial/progress";
import { SpotlightTour } from "../shared/tutorial/SpotlightTour";
import { ONEPIECE_THEME } from "./decks/theme";
import { explainText, GUIDED_DECKS, GUIDED_SEED, guidedSteps, oneHint } from "./learn/guided";
import { useMemberStore } from "../../stores/memberStore";
import type { BotLevel, CustomDeck, DeckSpec, Seat, SeatSetup } from "./engine/types";
import { OnePieceTable } from "./table/OnePieceTable";
import { useOnePieceMatch } from "./useOnePieceMatch";

type Mode = "ai" | "local";
const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

interface Setup {
  mode: Mode;
  /** "prebuilt:<id>" or "saved:<id>" per seat. */
  deckIds: [string, string];
  level: BotLevel;
}

const field = "min-h-11 w-full rounded border border-[#f2c14e]/40 bg-[#0d1b2a] px-2 text-[#f3ead8]";

export function OnePiecePage() {
  const { t } = useTranslation("onepiece");
  const memberName = useMemberStore((s) => s.member?.displayName) ?? "";
  const engine = useOnePieceMatch();
  const { start: startEngine, act: actEngine, answer: answerEngine } = engine;
  const [setup, setSetup] = useState<Setup | null>(null);
  const [playing, setPlaying] = useState(false);
  const [shownSeat, setShownSeat] = useState<Seat>("south");
  const [handoffTo, setHandoffTo] = useState<Seat | null>(null);
  const [saved] = useState<SavedHubDeck[]>(() => loadHubDecks("onepiece"));
  const [searchParams, setSearchParams] = useSearchParams();
  const [guided, setGuided] = useState(false);
  const [progress, setProgress] = useState<TutorialProgress>(() => loadProgress("onepiece"));
  const updateProgress = useCallback((change: Partial<TutorialProgress>) => setProgress((current) => saveProgress("onepiece", { ...current, ...change })), []);

  useEffect(() => {
    if (setup || engine.decks.length === 0) return;
    const first = saved[0] ? `saved:${saved[0].id}` : `prebuilt:${engine.decks[0]!.id}`;
    setSetup({ mode: "ai", deckIds: [first, `prebuilt:${engine.decks[1]?.id ?? engine.decks[0]!.id}`], level: "normal" });
  }, [engine.decks, setup, saved]);

  const specFor = (choice: string): DeckSpec => {
    if (choice.startsWith("saved:")) {
      const deck = saved.find((each) => each.id === choice.slice(6));
      if (deck) return deck.deck as CustomDeck;
    }
    return choice.replace(/^prebuilt:/, "");
  };

  const names: Record<Seat, string> = useMemo(
    () =>
      setup?.mode === "local"
        ? { south: t("setup.playerOne"), north: t("setup.playerTwo") }
        : { south: memberName || t("setup.playerOne"), north: t("setup.ai") },
    [setup?.mode, memberName, t],
  );

  const startMatch = async () => {
    if (!setup) return;
    const seats: [SeatSetup, SeatSetup] = [{ kind: "human" }, setup.mode === "local" ? { kind: "human" } : { kind: "bot", level: setup.level }];
    setShownSeat("south");
    setHandoffTo(null);
    setPlaying(true);
    await engine.start([specFor(setup.deckIds[0]), specFor(setup.deckIds[1])], seats);
  };

  // Same device: when the engine waits on the other person, cover the table
  // until they take the device, so neither sees the other's hand.
  const actor = engine.views?.[shownSeat]?.actor;
  const ended = engine.views?.[shownSeat]?.ended;
  useEffect(() => {
    if (!playing || setup?.mode !== "local" || ended || !actor) return;
    if (actor !== shownSeat && handoffTo === null) setHandoffTo(actor);
  }, [actor, ended, playing, setup?.mode, shownSeat, handoffTo]);

  const leave = async () => {
    await engine.leave();
    setPlaying(false);
    setGuided(false);
  };

  // The guided first game: the starter deck against the easy AI, same shuffle every time.
  const startGuided = useCallback(async () => {
    setSetup((current) => (current ? { ...current, mode: "ai", level: "easy" } : current));
    setShownSeat("south");
    setHandoffTo(null);
    setGuided(true);
    setPlaying(true);
    await startEngine(GUIDED_DECKS, [{ kind: "human" }, { kind: "bot", level: "easy" }], GUIDED_SEED);
  }, [startEngine]);

  // "/onepiece?guided=1" (from the primer or the hub) starts the guided game once the engine is ready.
  useEffect(() => {
    if (searchParams.get("guided") !== "1" || engine.status !== "ready" || playing) return;
    setSearchParams({}, { replace: true });
    void startGuided();
  }, [searchParams, setSearchParams, engine.status, playing, startGuided]);

  // Each finished game counts toward hints fading out.
  const finished = engine.views?.[shownSeat]?.ended ?? false;
  useEffect(() => {
    if (playing && finished) updateProgress({ gamesPlayed: loadProgress("onepiece").gamesPlayed + 1 });
  }, [playing, finished, updateProgress]);

  const steps = useMemo(
    () => guidedSteps(t, { act: (index, stateId) => actEngine(shownSeat, index, stateId), answer: (reply, stateId) => answerEngine(shownSeat, stateId, reply) }),
    [t, actEngine, answerEngine, shownSeat],
  );
  // Finished or skipped, the guided game is done for this device; the match itself goes on.
  const endTour = useCallback(() => {
    updateProgress({ tourDone: true });
    setGuided(false);
  }, [updateProgress]);

  const view = engine.views?.[shownSeat];

  return (
    <div className="min-h-screen bg-[#0a1622] text-[#f3ead8]">
      <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#f2c14e]/30 px-4">
        <Link to="/" className="touch-target text-sm text-[#f2c14e] no-underline hover:text-white">← {t("backToHub")}</Link>
        <h1 className="font-display text-2xl text-[#f3ead8]">
          One Piece <span className="align-middle text-xs text-[#f3ead8]/70">{t("preview")}</span>
        </h1>
        {playing ? (
          <button type="button" onClick={() => void leave()} className="touch-target min-h-11 text-sm text-[#f2c14e] hover:text-white">{t("leave")}</button>
        ) : (
          <span className="w-12" />
        )}
      </header>

      {engine.status === "error" && <p role="alert" className="mx-auto mt-8 max-w-xl rounded bg-red-900/60 p-4">{t("engineError", { error: engine.error })}</p>}
      {engine.status === "loading" && <p className="mt-10 text-center" role="status">{t("loading")}</p>}

      {engine.status === "ready" && setup && !playing && (
        <form
          className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-4"
          onSubmit={(event) => {
            event.preventDefault();
            void startMatch();
          }}
        >
          <fieldset className="flex gap-2">
            <legend className="mb-2 text-sm text-[#f2c14e]">{t("setup.mode")}</legend>
            {(["ai", "local"] as const).map((mode) => (
              <label key={mode} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded border px-3 focus-within:ring-2 focus-within:ring-[#f2c14e] ${setup.mode === mode ? "border-[#f2c14e] bg-[#f2c14e]/15" : "border-[#f2c14e]/40"}`}>
                <input type="radio" name="mode" value={mode} checked={setup.mode === mode} onChange={() => setSetup({ ...setup, mode })} className="sr-only" />
                {t(mode === "ai" ? "setup.vsAi" : "setup.sameDevice")}
              </label>
            ))}
          </fieldset>
          {([0, 1] as const).map((seat) => (
            <label key={seat} className="flex flex-col gap-1 text-sm">
              <span className="text-[#f2c14e]">{t("setup.deckFor", { name: seat === 0 ? names.south : names.north })}</span>
              <select
                className={field}
                value={setup.deckIds[seat]}
                onChange={(event) => {
                  const deckIds: [string, string] = [...setup.deckIds];
                  deckIds[seat] = event.target.value;
                  setSetup({ ...setup, deckIds });
                }}
              >
                {saved.length > 0 && (
                  <optgroup label={t("setup.yourDecks")}>
                    {saved.map((deck) => (
                      <option key={deck.id} value={`saved:${deck.id}`}>
                        {deck.favorite ? "★ " : ""}
                        {deck.name}
                        {deck.legal ? "" : ` (${t("decks.notLegal")})`}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={t("setup.prebuilt")}>
                  {engine.decks.map((deck) => (
                    <option key={deck.id} value={`prebuilt:${deck.id}`}>{deck.name}</option>
                  ))}
                </optgroup>
              </select>
            </label>
          ))}
          {setup.mode === "ai" && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[#f2c14e]">{t("setup.level")}</span>
              <select className={field} value={setup.level} onChange={(event) => setSetup({ ...setup, level: event.target.value as BotLevel })}>
                {LEVELS.map((level) => (
                  <option key={level} value={level}>{t(`setup.levels.${level}`)}</option>
                ))}
              </select>
            </label>
          )}
          <div className={`flex flex-col gap-2 rounded-lg border p-3 ${progress.tourDone ? "border-[#f2c14e]/30" : "border-[#f2c14e]"}`}>
            <span className="text-sm text-[#f2c14e]">{t("learn.newHere")}</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void startGuided()} className="min-h-11 flex-1 rounded border border-[#f2c14e] px-3 text-sm hover:bg-[#f2c14e]/15">{t("learn.playGuided")}</button>
              <Link to="/onepiece/learn" className="flex min-h-11 flex-1 items-center justify-center rounded border border-[#f2c14e]/50 px-3 text-sm text-[#f3ead8] no-underline hover:bg-[#f2c14e]/15">{t("learn.readPrimer")}</Link>
            </div>
          </div>
          <button type="submit" className="min-h-12 rounded bg-[#c8302c] font-semibold text-white hover:bg-[#e03a35]">{t("setup.start")}</button>
          <Link to="/onepiece/decks" className="flex min-h-11 items-center justify-center rounded border border-[#f2c14e]/50 text-sm text-[#f3ead8] no-underline hover:bg-[#f2c14e]/15">{t("setup.buildDecks")}</Link>
          <p className="text-xs text-[#f3ead8]/60">{t("setup.disclaimer")}</p>
        </form>
      )}

      {playing && handoffTo && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#0a1622] px-4 text-center">
          <p className="font-display text-2xl text-[#f2c14e]">{t("handoff.title", { name: names[handoffTo] })}</p>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setShownSeat(handoffTo);
              setHandoffTo(null);
            }}
            className="min-h-12 rounded bg-[#c8302c] px-6 font-semibold text-white"
          >
            {t("handoff.ready", { name: names[handoffTo] })}
          </button>
        </div>
      )}

      {playing && !view && engine.status === "ready" && <p className="mt-10 text-center" role="status">{t("shuffling")}</p>}
      {playing && view && !handoffTo && (
        <HintLayer
          theme={ONEPIECE_THEME}
          hint={oneHint(t, view)}
          showHints={hintsOn(progress)}
          onToggleHints={(on) => updateProgress({ hints: on })}
          explain={(key) => explainText(t, key)}
        >
          <OnePieceTable
            view={view}
            names={names}
            cards={engine.cards}
            rejection={engine.rejection}
            onAct={(index) => engine.act(shownSeat, index, view.stateId)}
            onAnswer={(answer) => engine.answer(shownSeat, view.stateId, answer)}
            onConcede={() => engine.concede(shownSeat)}
          />
        </HintLayer>
      )}
      {playing && guided && view && !handoffTo && <SpotlightTour theme={ONEPIECE_THEME} steps={steps} view={view} ended={view.ended} onDone={endTour} />}
    </div>
  );
}
