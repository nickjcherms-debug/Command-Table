import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { useMemberStore } from "../../stores/memberStore";
import type { Seat, SeatSetup } from "./engine/types";
import { SwuTable } from "./table/SwuTable";
import { useSwuMatch } from "./useSwuMatch";

type Mode = "ai" | "local";

interface Setup {
  mode: Mode;
  /** Leader set codes; empty for a random leader. */
  leaders: [string, string];
}

const RANDOM = "";

const field = "min-h-11 w-full rounded border border-[#3a4660] bg-[#0d1220] px-2 text-[#e8ecf4]";

export function SwuPage() {
  const { t } = useTranslation("swu");
  const memberName = useMemberStore((s) => s.member?.displayName) ?? "";
  const engine = useSwuMatch();
  const [setup, setSetup] = useState<Setup>({ mode: "ai", leaders: [RANDOM, RANDOM] });
  const [playing, setPlaying] = useState(false);
  const [shownSeat, setShownSeat] = useState<Seat>("player_one");
  const [handoffTo, setHandoffTo] = useState<Seat | null>(null);

  const names: Record<Seat, string> = useMemo(
    () =>
      setup.mode === "local"
        ? { player_one: t("setup.playerOne"), player_two: t("setup.playerTwo") }
        : // The engine names winners by player name, so the two must differ.
          { player_one: memberName && memberName !== t("setup.ai") ? memberName : t("setup.playerOne"), player_two: t("setup.ai") },
    [setup.mode, memberName, t],
  );

  const startMatch = async () => {
    const seats: [SeatSetup, SeatSetup] = [{ kind: "human" }, setup.mode === "local" ? { kind: "human" } : { kind: "bot" }];
    setShownSeat("player_one");
    setHandoffTo(null);
    setPlaying(true);
    await engine.start([setup.leaders[0] || null, setup.leaders[1] || null], [names.player_one, names.player_two], seats);
  };

  // Same device: when the engine waits only on the other person, cover the
  // table until they take the device, so neither sees the other's hand.
  const actors = engine.views?.[shownSeat]?.actors;
  const ended = engine.views?.[shownSeat]?.ended;
  useEffect(() => {
    if (!playing || setup.mode !== "local" || ended || !actors || actors.length === 0 || actors.includes(shownSeat)) return;
    if (handoffTo === null) setHandoffTo(actors[0]!);
  }, [actors, ended, playing, setup.mode, shownSeat, handoffTo]);

  const leave = async () => {
    await engine.leave();
    setPlaying(false);
  };

  const view = engine.views?.[shownSeat];

  return (
    <div className="min-h-screen bg-[#0b1020] text-[#e8ecf4]">
      <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#a8741a]/50 px-4">
        <Link to="/" className="text-sm text-[#ffd166] no-underline hover:text-white">← {t("backToHub")}</Link>
        <h1 className="font-display text-2xl text-[#e8ecf4]">
          Star Wars: Unlimited <span className="align-middle text-xs text-[#e8ecf4]/70">{t("preview")}</span>
        </h1>
        {playing ? (
          <button type="button" onClick={() => void leave()} className="min-h-11 text-sm text-[#ffd166] hover:text-white">{t("leave")}</button>
        ) : (
          <span className="w-12" />
        )}
      </header>

      {engine.status === "error" && (
        <p role="alert" className="mx-auto mt-8 max-w-xl rounded bg-red-900/60 p-4">{t("engineError", { error: engine.error })}</p>
      )}
      {engine.status === "loading" && <p className="mt-10 text-center" role="status">{t("loading")}</p>}

      {engine.status === "ready" && !playing && (
        <form
          className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-4"
          onSubmit={(event) => {
            event.preventDefault();
            void startMatch();
          }}
        >
          <fieldset className="flex gap-2">
            <legend className="mb-2 text-sm text-[#ffd166]">{t("setup.mode")}</legend>
            {(["ai", "local"] as const).map((mode) => (
              <label key={mode} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded border px-3 focus-within:ring-2 focus-within:ring-[#ffd166] ${setup.mode === mode ? "border-[#ffd166] bg-[#a8741a]/30" : "border-[#a8741a]"}`}>
                <input type="radio" name="mode" value={mode} checked={setup.mode === mode} onChange={() => setSetup({ ...setup, mode })} className="sr-only" />
                {t(mode === "ai" ? "setup.vsAi" : "setup.sameDevice")}
              </label>
            ))}
          </fieldset>
          {([0, 1] as const).map((seat) => (
            <label key={seat} className="flex flex-col gap-1 text-sm">
              <span className="text-[#ffd166]">{t("setup.leaderFor", { name: seat === 0 ? names.player_one : names.player_two })}</span>
              <select
                className={field}
                value={setup.leaders[seat]}
                onChange={(event) => {
                  const leaders: [string, string] = [...setup.leaders];
                  leaders[seat] = event.target.value;
                  setSetup({ ...setup, leaders });
                }}
              >
                <option value={RANDOM}>{t("setup.randomLeader")}</option>
                {engine.leaders.map((leader) => (
                  <option key={leader.setCode} value={leader.setCode}>
                    {leader.subtitle ? `${leader.title} — ${leader.subtitle}` : leader.title}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <p className="text-xs text-[#e8ecf4]/70">{t("setup.deckNote")}</p>
          <button type="submit" className="min-h-12 rounded bg-[#a8741a] font-semibold text-[#e8ecf4] hover:bg-[#c58a22]">{t("setup.start")}</button>
          <p className="text-xs text-[#e8ecf4]/60">{t("setup.disclaimer")}</p>
        </form>
      )}

      {playing && handoffTo && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#0b1020] px-4 text-center">
          <p className="font-display text-2xl text-[#ffd166]">{t("handoff.title", { name: names[handoffTo] })}</p>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setShownSeat(handoffTo);
              setHandoffTo(null);
            }}
            className="min-h-12 rounded bg-[#a8741a] px-6 font-semibold text-[#e8ecf4]"
          >
            {t("handoff.ready", { name: names[handoffTo] })}
          </button>
        </div>
      )}

      {playing && !view && engine.status === "ready" && <p className="mt-10 text-center" role="status">{t("shuffling")}</p>}
      {playing && view && !handoffTo && (
        <SwuTable
          view={view}
          names={names}
          cards={engine.cards}
          log={engine.logs[shownSeat] ?? []}
          rejection={engine.rejection}
          onAct={(action) => engine.act(shownSeat, action)}
          onConcede={() => engine.concede(shownSeat)}
        />
      )}
    </div>
  );
}
