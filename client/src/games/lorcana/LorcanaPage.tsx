import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { loadGameDecks } from "../../services/gameDecks";
import { useMemberStore } from "../../stores/memberStore";
import { DeckShelf } from "../shared/decks/DeckShelf";
import { useMatchMusic } from "../shared/hud/cues";
import { OnlineRoom, type OnlineGame } from "../shared/online/OnlineRoom";
import type { BotLevel, CardInfo, Seat, SeatSetup, SeatView } from "./engine/types";
import { LorcanaTable } from "./table/LorcanaTable";
import { parseOnlineAction, type OnlineAction } from "./onlineAction";
import { useLorcanaMatch } from "./useLorcanaMatch";
import { GameEmblem } from "../../components/brand/Emblems";
import { GameLoading } from "../../components/chrome/GameLoading";
import { GameShell } from "../../components/chrome/GameShell";
import { GameReportButton } from "../shared/report/GameReportButton";
import { GameHudMenu } from "../shared/hud/MatchHud";
import { useHubTableLayout } from "../shared/useHubTableLayout";
import { GameStartPage, StartBack, type StartChoice } from "../shared/start/GameStartPage";
import { reportableCards } from "../shared/report/reportableCards";

type Mode = "ai" | "local" | "online";

/** Card ids a seat's view shows (every face-up card); online play sends the other device only these. */
const visibleCardIds = (view: SeatView) =>
  [
    ...Object.values(view.players).flatMap((player) => [...player.hand, ...player.play, ...player.inkwell, ...player.discard]),
    ...view.choices.flatMap((choice) => choice.cards),
  ].flatMap((card) => (card.definitionId ? [card.definitionId] : []));
const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

interface Setup {
  mode: Mode;
  deckIds: [string, string];
  level: BotLevel;
}

const field = "min-h-11 w-full rounded border border-[#e8c46a]/60 bg-[#0d173a] px-2 text-[#f4ecd6]";

export function LorcanaPage() {
  const { t } = useTranslation("lorcana");
  const { t: tOnline } = useTranslation("online");
  const memberName = useMemberStore((s) => s.member?.displayName) ?? "";
  const engine = useLorcanaMatch();
  const reportCards = useMemo(() => reportableCards(engine.cards, (card) => ({ name: card.version ? `${card.name} - ${card.version}` : card.name, text: card.text ?? null })), [engine.cards]);
  const { t: tDecks } = useTranslation("decks");
  const [savedDecks, setSavedDecks] = useState(() => loadGameDecks("lorcana"));
  // Legal saved decks sit beside the prebuilt ones, under a prefixed id.
  const decks = useMemo(
    () => [...engine.decks, ...savedDecks.filter((deck) => deck.legal).map((deck) => ({ id: `saved:${deck.id}`, name: deck.name, cards: deck.text }))],
    [engine.decks, savedDecks],
  );
  const [setup, setSetup] = useState<Setup | null>(null);
  // null: the start page; otherwise the way to play the player picked there.
  const [stage, setStage] = useState<StartChoice | null>(null);
  const { arcana, toggle: toggleLayout } = useHubTableLayout();
  const { t: tGame } = useTranslation("game");
  const [playing, setPlaying] = useState(false);
  useMatchMusic(playing);
  const [shownSeat, setShownSeat] = useState<Seat>("player_one");
  const [handoffTo, setHandoffTo] = useState<Seat | null>(null);

  useEffect(() => {
    if (setup || engine.decks.length === 0) return;
    setSetup({ mode: stage && stage !== "decks" ? stage : "ai", deckIds: [engine.decks[0]!.id, engine.decks[1]?.id ?? engine.decks[0]!.id], level: "normal" });
  }, [engine.decks, setup, stage]);

  const names: Record<Seat, string> = useMemo(
    () =>
      setup?.mode === "local"
        ? { player_one: t("setup.playerOne"), player_two: t("setup.playerTwo") }
        : { player_one: memberName || t("setup.playerOne"), player_two: t("setup.ai") },
    [setup?.mode, memberName, t],
  );

  const startMatch = async () => {
    if (!setup) return;
    setPlaying(true);
    if (setup.mode === "online") return; // the room starts the match once an opponent joins
    const list = (seat: 0 | 1) => decks.find((deck) => deck.id === setup.deckIds[seat])!.cards;
    const seats: [SeatSetup, SeatSetup] = [
      { kind: "human" },
      setup.mode === "local" ? { kind: "human" } : { kind: "bot", level: setup.level },
    ];
    setShownSeat("player_one");
    setHandoffTo(null);
    await engine.start([list(0), list(1)], seats);
  };

  // Same device: when the engine waits on the other person, cover the table
  // until they take the device, so neither sees the other's hand.
  const actor = engine.views?.[shownSeat]?.actor;
  const winner = engine.views?.[shownSeat]?.winner;
  useEffect(() => {
    if (!playing || setup?.mode !== "local" || winner || !actor) return;
    if (actor !== shownSeat && handoffTo === null) setHandoffTo(actor);
  }, [actor, winner, playing, setup?.mode, shownSeat, handoffTo]);

  const leave = async () => {
    await engine.leave();
    setPlaying(false);
  };

  const view = engine.views?.[shownSeat];

  // Online play: this device hosts (engine here) or joins (engine on the host's device).
  // An online setup is a prebuilt deck id, or a whole pasted list (it has line breaks).
  const deckList = (setupValue: string) => {
    if (setupValue.includes("\n")) return setupValue;
    const deck = engine.decks.find((candidate) => candidate.id === setupValue);
    if (!deck) throw new Error(`Unknown deck ${setupValue}`);
    return deck.cards;
  };
  const ownDeck = setup && decks.find((deck) => deck.id === setup.deckIds[0]);
  const online: OnlineGame<SeatView, OnlineAction, string, CardInfo> = {
    protocol: "lorcana-4",
    setup: ownDeck ? (ownDeck.id.startsWith("saved:") ? ownDeck.cards : ownDeck.id) : "",
    parseSetup: (value) => (typeof value === "string" && value.length <= 20_000 ? value : null),
    parseAction: parseOnlineAction,
    start: (host, guest) => engine.start([deckList(host.setup), deckList(guest.setup)], [{ kind: "human" }, { kind: "human" }]),
    view: (seat) => engine.views?.[seat],
    cards: engine.cards,
    visibleCardIds,
    rejection: engine.rejection,
    act: (seat, action) =>
      "pass" in action ? engine.pass(seat)
      : "alterHand" in action ? engine.alterHand(seat, action.alterHand, action.stateId)
      : "choose" in action ? engine.choose(seat, action.choose, action.answer, action.stateId)
      : engine.act(seat, action.index, action.stateId),
    concede: engine.concede,
    leave: engine.leave,
    renderTable: ({ view: seatView, onAct, ...props }) => (
      <LorcanaTable
        view={seatView}
        onAct={(index) => onAct({ index, stateId: seatView.stateId })}
        onAlterHand={(cardIds) => onAct({ alterHand: cardIds, stateId: seatView.stateId })}
        onChoose={(choose, answer) => onAct({ choose, answer, stateId: seatView.stateId })}
        onPass={() => onAct({ pass: true })}
        {...props}
      />
    ),
  };

  return (
    <GameShell>
    <div className="flex-1 bg-[#13204a] text-[#f4ecd6]">
      {!playing && (
        <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#e8c46a]/30 px-4">
        <h1 className="inline-flex items-center gap-3 font-['Cormorant_Garamond'] text-2xl font-semibold italic text-[#f3d993]">
          <GameEmblem game="lorcana" size={36} />
          Disney Lorcana <span className="align-middle text-xs not-italic text-[#f4ecd6]/70">{t("preview")}</span>
        </h1>
        <span className="w-12" />
        </header>
      )}
      {playing && (
        <GameHudMenu
          options=<>
              <button type="button" onClick={toggleLayout}>{tGame(arcana ? "hudMenu.layoutClassic" : "hudMenu.layoutArcana")}</button>
              <GameReportButton game="lorcana" cards={reportCards} className="hover:bg-white/10" />
            </>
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
      {engine.status === "loading" && stage !== null && <GameLoading game="lorcana" label={t("loading")} />}

      {!playing && stage === null && (
        <GameStartPage
          game="lorcana"
          name="Disney Lorcana"
          accent="#e8c46a"
          panel="#0d173a"
          onChoose={(choice) => {
            setStage(choice);
            if (choice !== "decks") setSetup((current) => (current ? { ...current, mode: choice } : current));
          }}
        />
      )}
      {!playing && stage !== null && <StartBack accent="#e8c46a" onBack={() => setStage(null)} />}

      {engine.status === "ready" && setup && !playing && stage !== null && stage !== "decks" && (
        <form
          className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-4"
          onSubmit={(event) => {
            event.preventDefault();
            void startMatch();
          }}
        >
          <fieldset className="flex gap-2">
            <legend className="mb-2 text-sm text-[#f3d993]">{t("setup.mode")}</legend>
            {(["ai", "local", "online"] as const).map((mode) => (
              <label key={mode} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded border px-3 focus-within:ring-2 focus-within:ring-[#f3d993] ${setup.mode === mode ? "border-[#e8c46a] bg-[#e8c46a]/15" : "border-[#e8c46a]/40"}`}>
                <input type="radio" name="mode" value={mode} checked={setup.mode === mode} onChange={() => setSetup({ ...setup, mode })} className="sr-only" />
                {mode === "online" ? tOnline("mode") : t(mode === "ai" ? "setup.vsAi" : "setup.sameDevice")}
              </label>
            ))}
          </fieldset>
          {(setup.mode === "online" ? ([0] as const) : ([0, 1] as const)).map((seat) => (
            <label key={seat} className="flex flex-col gap-1 text-sm">
              <span className="text-[#f3d993]">{t("setup.deckFor", { name: seat === 0 ? names.player_one : names.player_two })}</span>
              <select
                className={field}
                value={setup.deckIds[seat]}
                onChange={(event) => {
                  const deckIds: [string, string] = [...setup.deckIds];
                  deckIds[seat] = event.target.value;
                  setSetup({ ...setup, deckIds });
                }}
              >
                {decks.map((deck) => (
                  <option key={deck.id} value={deck.id}>{deck.name}</option>
                ))}
              </select>
            </label>
          ))}
          {setup.mode === "ai" && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[#f3d993]">{t("setup.level")}</span>
              <select className={field} value={setup.level} onChange={(event) => setSetup({ ...setup, level: event.target.value as BotLevel })}>
                {LEVELS.map((level) => (
                  <option key={level} value={level}>{t(`setup.levels.${level}`)}</option>
                ))}
              </select>
            </label>
          )}
          <button type="submit" className="min-h-12 rounded bg-[#e8c46a] font-semibold text-[#13204a] hover:bg-[#f3d993]">{t("setup.start")}</button>
          <p className="text-xs text-[#f4ecd6]/60">{t("setup.disclaimer")}</p>
        </form>
      )}

      {engine.status === "ready" && !playing && stage !== null && (
        <DeckShelf
          game="lorcana"
          check={engine.checkDeck}
          placeholder={tDecks("lorcanaPlaceholder")}
          onChange={setSavedDecks}
          className="mx-auto mb-8 mt-6 max-w-xl border-[#e8c46a]/40 text-[#f4ecd6]"
        />
      )}

      {playing && setup?.mode === "online" && (
        <OnlineRoom game={online} name={names.player_one} onExit={() => setPlaying(false)} className="border-[#e8c46a]/60 bg-[#0d1424]" />
      )}

      {playing && setup?.mode !== "online" && handoffTo && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#13204a] px-4 text-center">
          <p className="font-['Cormorant_Garamond'] text-2xl italic text-[#f3d993]">{t("handoff.title", { name: names[handoffTo] })}</p>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setShownSeat(handoffTo);
              setHandoffTo(null);
            }}
            className="min-h-12 rounded bg-[#e8c46a] px-6 font-semibold text-[#13204a]"
          >
            {t("handoff.ready", { name: names[handoffTo] })}
          </button>
        </div>
      )}

      {playing && setup?.mode !== "online" && !view && engine.status === "ready" && <p className="mt-10 text-center" role="status">{t("shuffling")}</p>}
      {playing && setup?.mode !== "online" && view && !handoffTo && (
        <LorcanaTable
          view={view}
          names={names}
          cards={engine.cards}
          rejection={engine.rejection}
          onAct={(index) => engine.act(shownSeat, index, view.stateId)}
          onAlterHand={(cardIds) => engine.alterHand(shownSeat, cardIds, view.stateId)}
          onChoose={(choiceId, answer) => engine.choose(shownSeat, choiceId, answer, view.stateId)}
          onPass={() => engine.pass(shownSeat)}
          onConcede={() => engine.concede(shownSeat)}
        />
      )}
    </div>
    </GameShell>
  );
}
