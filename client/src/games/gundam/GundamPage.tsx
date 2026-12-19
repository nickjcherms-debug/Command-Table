import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useMemberStore } from "../../stores/memberStore";
import type { BotLevel, Seat, SeatSetup } from "./engine/types";
import { GundamTable } from "./table/GundamTable";
import { useGundamMatch } from "./useGundamMatch";

type Mode = "ai" | "local";
const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

interface Setup {
  mode: Mode;
  deckIds: [string, string];
  level: BotLevel;
}

const field = "min-h-11 w-full rounded border border-[#2b5d99] bg-[#0b1626] px-2 text-[#e6eef8]";

export function GundamPage() {
  const { t } = useTranslation("gundam");
  const memberName = useMemberStore((s) => s.member?.displayName) ?? "";
  const engine = useGundamMatch();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [playing, setPlaying] = useState(false);
  const [shownSeat, setShownSeat] = useState<Seat>("player_one");
  const [handoffTo, setHandoffTo] = useState<Seat | null>(null);

  useEffect(() => {
    if (setup || engine.decks.length === 0) return;
    setSetup({ mode: "ai", deckIds: [engine.decks[0]!, engine.decks[1] ?? engine.decks[0]!], level: "normal" });
  }, [engine.decks, setup]);

  const names: Record<Seat, string> = useMemo(
    () =>
      setup?.mode === "local"
        ? { player_one: t("setup.playerOne"), player_two: t("setup.playerTwo") }
        : { player_one: memberName || t("setup.playerOne"), player_two: t("setup.ai") },
    [setup?.mode, memberName, t],
  );

  const startMatch = async () => {
    if (!setup) return;
    const seats: [SeatSetup, SeatSetup] = [
      { kind: "human" },
      setup.mode === "local" ? { kind: "human" } : { kind: "bot", level: setup.level },
    ];
    setShownSeat("player_one");
    setHandoffTo(null);
    setPlaying(true);
    await engine.start(setup.deckIds, seats);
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
  };

  const view = engine.views?.[shownSeat];

  return (
    <div className="min-h-screen bg-[#0e1a2b] text-[#e6eef8]">
      <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#1f4e8c]/50 px-4">
        <Link to="/" className="text-sm text-[#7cc4ff] no-underline hover:text-white">← {t("backToHub")}</Link>
        <h1 className="font-display text-2xl text-[#e6eef8]">
          Gundam <span className="align-middle text-xs text-[#e6eef8]/70">{t("preview")}</span>
        </h1>
        {playing ? (
          <button type="button" onClick={() => void leave()} className="min-h-11 text-sm text-[#7cc4ff] hover:text-white">{t("leave")}</button>
        ) : (
          <span className="w-12" />
        )}
      </header>

      {engine.status === "error" && (
        <p role="alert" className="mx-auto mt-8 max-w-xl rounded bg-red-900/60 p-4">{t("engineError", { error: engine.error })}</p>
      )}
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
            <legend className="mb-2 text-sm text-[#7cc4ff]">{t("setup.mode")}</legend>
            {(["ai", "local"] as const).map((mode) => (
              <label key={mode} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded border px-3 focus-within:ring-2 focus-within:ring-[#7cc4ff] ${setup.mode === mode ? "border-[#7cc4ff] bg-[#1f4e8c]/30" : "border-[#1f4e8c]"}`}>
                <input type="radio" name="mode" value={mode} checked={setup.mode === mode} onChange={() => setSetup({ ...setup, mode })} className="sr-only" />
                {t(mode === "ai" ? "setup.vsAi" : "setup.sameDevice")}
              </label>
            ))}
          </fieldset>
          {([0, 1] as const).map((seat) => (
            <label key={seat} className="flex flex-col gap-1 text-sm">
              <span className="text-[#7cc4ff]">{t("setup.deckFor", { name: seat === 0 ? names.player_one : names.player_two })}</span>
              <select
                className={field}
                value={setup.deckIds[seat]}
                onChange={(event) => {
                  const deckIds: [string, string] = [...setup.deckIds];
                  deckIds[seat] = event.target.value;
                  setSetup({ ...setup, deckIds });
                }}
              >
                {engine.decks.map((deck) => (
                  <option key={deck} value={deck}>{t(`decks.${deck}`, { defaultValue: deck })}</option>
                ))}
              </select>
            </label>
          ))}
          {setup.mode === "ai" && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[#7cc4ff]">{t("setup.level")}</span>
              <select className={field} value={setup.level} onChange={(event) => setSetup({ ...setup, level: event.target.value as BotLevel })}>
                {LEVELS.map((level) => (
                  <option key={level} value={level}>{t(`setup.levels.${level}`)}</option>
                ))}
              </select>
            </label>
          )}
          <button type="submit" className="min-h-12 rounded bg-[#1f4e8c] font-semibold text-[#e6eef8] hover:bg-[#2763ad]">{t("setup.start")}</button>
          <p className="text-xs text-[#e6eef8]/60">{t("setup.disclaimer")}</p>
        </form>
      )}

      {playing && handoffTo && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#0e1a2b] px-4 text-center">
          <p className="font-display text-2xl text-[#7cc4ff]">{t("handoff.title", { name: names[handoffTo] })}</p>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setShownSeat(handoffTo);
              setHandoffTo(null);
            }}
            className="min-h-12 rounded bg-[#1f4e8c] px-6 font-semibold text-[#e6eef8]"
          >
            {t("handoff.ready", { name: names[handoffTo] })}
          </button>
        </div>
      )}

      {playing && !view && engine.status === "ready" && <p className="mt-10 text-center" role="status">{t("shuffling")}</p>}
      {playing && view && !handoffTo && (
        <GundamTable
          view={view}
          names={names}
          cards={engine.cards}
          rejection={engine.rejection}
          onAct={(index) => engine.act(shownSeat, index, view.stateId)}
          onConcede={() => engine.concede(shownSeat)}
        />
      )}
    </div>
  );
}
