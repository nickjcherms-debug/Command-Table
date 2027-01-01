import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { loadGameDecks } from "../../services/gameDecks";
import { useMemberStore } from "../../stores/memberStore";
import { DeckShelf } from "../shared/decks/DeckShelf";
import { useMatchMusic } from "../shared/hud/cues";
import { OnlineRoom, type OnlineGame } from "../shared/online/OnlineRoom";
import { parseSwuAction } from "./engine/actions";
import type { CardInfo, LogMessage, Seat, SeatSetup, SeatView, SwuAction } from "./engine/types";
import { visibleCardIds } from "./engine/visible";
import { SwuTable } from "./table/SwuTable";
import { useSwuMatch } from "./useSwuMatch";
import { GameEmblem } from "../../components/brand/Emblems";
import { GameLoading } from "../../components/chrome/GameLoading";
import { GameShell } from "../../components/chrome/GameShell";
import { GameReportButton } from "../shared/report/GameReportButton";
import { GameHudMenu } from "../shared/hud/MatchHud";
import { GameStartPage, StartBack, type StartChoice } from "../shared/start/GameStartPage";
import { reportableCards } from "../shared/report/reportableCards";

type Mode = "ai" | "local" | "online";

/** A seat's view with its game log, as it goes to the other device in online play. */
type OnlineView = SeatView & { log: LogMessage[] };

interface Setup {
  mode: Mode;
  /** Leader set codes; empty for a random leader. */
  leaders: [string, string];
  /** Saved deck ids; empty to play a random deck around the leader. */
  decks: [string, string];
}

/** An online setup is a leader code, or a whole SWUDB decklist. */
const MAX_SETUP = 20_000;

const RANDOM = "";

const isDeckText = (setup: string) => setup.trimStart().startsWith("{");
const leaderOf = (setup: string) => (setup && !isDeckText(setup) ? setup : null);
const deckOf = (setup: string) => (isDeckText(setup) ? setup : null);

const field = "min-h-11 w-full rounded border border-[#3a4660] bg-[#0d1220] px-2 text-[#e8ecf4]";

export function SwuPage() {
  const { t } = useTranslation("swu");
  const { t: tOnline } = useTranslation("online");
  const { t: tDecks } = useTranslation("decks");
  const memberName = useMemberStore((s) => s.member?.displayName) ?? "";
  const engine = useSwuMatch();
  const reportCards = useMemo(() => reportableCards(engine.cards, (card) => ({ name: card.subtitle ? `${card.title}, ${card.subtitle}` : card.title, text: [card.text, card.deployBox, card.epicAction].filter(Boolean).join("\n") || null })), [engine.cards]);
  const [setup, setSetup] = useState<Setup>({ mode: "ai", leaders: [RANDOM, RANDOM], decks: [RANDOM, RANDOM] });
  // null: the start page; otherwise the way to play the player picked there.
  const [stage, setStage] = useState<StartChoice | null>(null);
  const [savedDecks, setSavedDecks] = useState(() => loadGameDecks("swu"));
  const legalDecks = savedDecks.filter((deck) => deck.legal);
  const deckText = (id: string) => legalDecks.find((deck) => deck.id === id)?.text ?? null;
  const [playing, setPlaying] = useState(false);
  useMatchMusic(playing);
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
    setPlaying(true);
    if (setup.mode === "online") return; // the room starts the match once an opponent joins
    const seats: [SeatSetup, SeatSetup] = [{ kind: "human" }, setup.mode === "local" ? { kind: "human" } : { kind: "bot" }];
    setShownSeat("player_one");
    setHandoffTo(null);
    await engine.start([setup.leaders[0] || null, setup.leaders[1] || null], [deckText(setup.decks[0]), deckText(setup.decks[1])], [names.player_one, names.player_two], seats);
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

  // Online play: this device hosts (engine here) or joins (engine on the host's device).
  const onlineViews = useMemo(() => {
    const withLog = (seat: Seat): OnlineView | undefined => {
      const seatView = engine.views?.[seat];
      return seatView && { ...seatView, log: engine.logs[seat] ?? [] };
    };
    return { player_one: withLog("player_one"), player_two: withLog("player_two") };
  }, [engine.views, engine.logs]);
  const online: OnlineGame<OnlineView, SwuAction, string, CardInfo> = {
    protocol: "swu-2",
    setup: deckText(setup.decks[0]) ?? setup.leaders[0],
    parseSetup: (value) => (typeof value === "string" && value.length <= MAX_SETUP ? value : null),
    parseAction: parseSwuAction,
    // The engine names winners by player name, so the two must differ.
    start: (host, guest) =>
      engine.start(
        [leaderOf(host.setup), leaderOf(guest.setup)],
        [deckOf(host.setup), deckOf(guest.setup)],
        [host.name, guest.name === host.name ? `${guest.name} (2)` : guest.name],
        [{ kind: "human" }, { kind: "human" }],
      ),
    view: (seat) => onlineViews[seat],
    cards: engine.cards,
    visibleCardIds,
    rejection: engine.rejection,
    act: engine.act,
    concede: engine.concede,
    leave: engine.leave,
    renderTable: ({ view: seatView, ...props }) => <SwuTable view={seatView} log={seatView.log} {...props} />,
  };

  return (
    <GameShell>
    <div className="flex-1 bg-[#0b1020] text-[#e8ecf4]">
      {!playing && (
        <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#a8741a]/50 px-4">
        <h1 className="inline-flex items-center gap-3 font-display text-2xl text-[#e8ecf4]">
          <GameEmblem game="swu" size={36} />
          Star Wars: Unlimited <span className="align-middle text-xs text-[#e8ecf4]/70">{t("preview")}</span>
        </h1>
        <span className="w-12" />
        </header>
      )}
      {playing && (
        <GameHudMenu
          options=<GameReportButton game="swu" cards={reportCards} className="hover:bg-white/10" />
          onConcede={setup?.mode !== "online" && view ? () => engine.concede(shownSeat) : undefined}
          onMainMenu={() => {
            void leave();
            setStage(null);
          }}
        />
      )}

      {engine.status === "error" && (
        <p role="alert" className="mx-auto mt-8 max-w-xl rounded bg-red-900/60 p-4">{t("engineError", { error: engine.error })}</p>
      )}
      {engine.status === "loading" && stage !== null && <GameLoading game="swu" label={t("loading")} />}

      {!playing && stage === null && (
        <GameStartPage
          game="swu"
          name="Star Wars: Unlimited"
          accent="#ffd166"
          panel="#0d1220"
          onChoose={(choice) => {
            setStage(choice);
            if (choice !== "decks") setSetup((current) => ({ ...current, mode: choice }));
          }}
        />
      )}
      {!playing && stage !== null && <StartBack accent="#ffd166" onBack={() => setStage(null)} />}

      {engine.status === "ready" && !playing && stage !== null && stage !== "decks" && (
        <form
          className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-4"
          onSubmit={(event) => {
            event.preventDefault();
            void startMatch();
          }}
        >
          <fieldset className="flex gap-2">
            <legend className="mb-2 text-sm text-[#ffd166]">{t("setup.mode")}</legend>
            {(["ai", "local", "online"] as const).map((mode) => (
              <label key={mode} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded border px-3 focus-within:ring-2 focus-within:ring-[#ffd166] ${setup.mode === mode ? "border-[#ffd166] bg-[#a8741a]/30" : "border-[#a8741a]"}`}>
                <input type="radio" name="mode" value={mode} checked={setup.mode === mode} onChange={() => setSetup({ ...setup, mode })} className="sr-only" />
                {mode === "online" ? tOnline("mode") : t(mode === "ai" ? "setup.vsAi" : "setup.sameDevice")}
              </label>
            ))}
          </fieldset>
          {(setup.mode === "online" ? ([0] as const) : ([0, 1] as const)).map((seat) => (
            <div key={seat} className="flex flex-col gap-2">
            {legalDecks.length > 0 && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-[#ffd166]">{tDecks("pick")}</span>
                <select
                  className={field}
                  value={setup.decks[seat]}
                  onChange={(event) => {
                    const decks: [string, string] = [...setup.decks];
                    decks[seat] = event.target.value;
                    setSetup({ ...setup, decks });
                  }}
                >
                  <option value={RANDOM}>{tDecks("random")}</option>
                  {legalDecks.map((deck) => (
                    <option key={deck.id} value={deck.id}>{deck.name}</option>
                  ))}
                </select>
              </label>
            )}
            {!setup.decks[seat] && (
            <label className="flex flex-col gap-1 text-sm">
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
            )}
            </div>
          ))}
          <p className="text-xs text-[#e8ecf4]/70">{t("setup.deckNote")}</p>
          <button type="submit" className="min-h-12 rounded bg-[#a8741a] font-semibold text-[#e8ecf4] hover:bg-[#c58a22]">{t("setup.start")}</button>
          <p className="text-xs text-[#e8ecf4]/60">{t("setup.disclaimer")}</p>
        </form>
      )}

      {engine.status === "ready" && !playing && stage !== null && (
        <DeckShelf game="swu" check={engine.checkDeck} placeholder={tDecks("swuPlaceholder")} onChange={setSavedDecks} className="mx-auto mb-8 mt-6 max-w-xl border-[#3a4660] text-[#e8ecf4]" />
      )}

      {playing && setup.mode === "online" && (
        <OnlineRoom game={online} name={names.player_one} onExit={() => setPlaying(false)} className="border-[#a8741a] bg-[#0d1220]" />
      )}

      {playing && setup.mode !== "online" && handoffTo && (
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

      {playing && setup.mode !== "online" && !view && engine.status === "ready" && <p className="mt-10 text-center" role="status">{t("shuffling")}</p>}
      {playing && setup.mode !== "online" && view && !handoffTo && (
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
    </GameShell>
  );
}
