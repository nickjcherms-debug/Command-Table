import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { loadGameDecks } from "../../services/gameDecks";
import { useMemberStore } from "../../stores/memberStore";
import { DeckShelf } from "../shared/decks/DeckShelf";
import { useMatchMusic } from "../shared/hud/cues";
import { OnlineRoom, type OnlineGame } from "../shared/online/OnlineRoom";
import { visibleCardIds } from "./engine/visible";

import type { BotLevel, CardInfo, SeatView, PrebuiltDeck, Seat, SeatSetup } from "./engine/types";
import { FabTable } from "./table/FabTable";
import { useFabMatch } from "./useFabMatch";
import { GameEmblem } from "../../components/brand/Emblems";
import { GameLoading } from "../../components/chrome/GameLoading";
import { GameShell } from "../../components/chrome/GameShell";
import { GameReportButton } from "../shared/report/GameReportButton";
import { GameHudMenu } from "../shared/hud/MatchHud";
import { GameStartPage, StartBack, type StartChoice } from "../shared/start/GameStartPage";
import { reportableCards } from "../shared/report/reportableCards";

type Mode = "ai" | "local" | "online";

/** An action from either device: an index into the seat's offered actions, for the table state it was offered in. */
type OnlineAction = { index: number; stateId: number };

/** Trust boundary for actions from another device; the engine refuses stale or out-of-range picks itself. */
const parseOnlineAction = (value: unknown): OnlineAction | null => {
  const a = value as Partial<OnlineAction> | null;
  return a && Number.isInteger(a.index) && Number.isInteger(a.stateId) && a.index! >= 0 ? { index: a.index!, stateId: a.stateId! } : null;
};
const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

interface Setup {
  mode: Mode;
  deckIds: [string, string];
  level: BotLevel;
}

const field = "min-h-11 w-full rounded border border-[#8c2a24] bg-[#120d0d] px-2 text-[#eee3dc]";

/** The prebuilt decks grouped by hero, heroes in alphabetical order. */
function byHero(decks: PrebuiltDeck[]): [string, PrebuiltDeck[]][] {
  const groups = new Map<string, PrebuiltDeck[]>();
  for (const deck of decks) groups.set(deck.hero, [...(groups.get(deck.hero) ?? []), deck]);
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function FabPage() {
  const { t } = useTranslation("fab");
  const { t: tOnline } = useTranslation("online");
  const memberName = useMemberStore((s) => s.member?.displayName) ?? "";
  const engine = useFabMatch();
  const reportCards = useMemo(() => reportableCards(engine.cards, (card) => ({ name: card.name, text: card.text })), [engine.cards]);
  const { t: tDecks } = useTranslation("decks");
  const [savedDecks, setSavedDecks] = useState(() => loadGameDecks("fab"));
  const legalSaved = savedDecks.filter((deck) => deck.legal);
  // A saved deck is offered under a prefixed id and played as its pasted list.
  const deckValue = (id: string) =>
    id.startsWith("saved:") ? (legalSaved.find((deck) => `saved:${deck.id}` === id)?.text ?? engine.decks[0]?.id ?? id) : id;
  const [setup, setSetup] = useState<Setup | null>(null);
  // null: the start page; otherwise the way to play the player picked there.
  const [stage, setStage] = useState<StartChoice | null>(null);
  const [playing, setPlaying] = useState(false);
  useMatchMusic(playing);
  const [shownSeat, setShownSeat] = useState<Seat>("player_one");
  const [handoffTo, setHandoffTo] = useState<Seat | null>(null);
  const groups = useMemo(() => byHero(engine.decks), [engine.decks]);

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
    const seats: [SeatSetup, SeatSetup] = [
      { kind: "human" },
      setup.mode === "local" ? { kind: "human" } : { kind: "bot", level: setup.level },
    ];
    setShownSeat("player_one");
    setHandoffTo(null);
    await engine.start([deckValue(setup.deckIds[0]), deckValue(setup.deckIds[1])], seats);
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

  // Online play: this device hosts (engine here) or joins (engine on the host's device).
  const online: OnlineGame<SeatView, OnlineAction, string, CardInfo> = {
    protocol: "fab-2",
    setup: setup ? deckValue(setup.deckIds[0]) : "",
    parseSetup: (value) => (typeof value === "string" && value.length <= 20_000 ? value : null),
    parseAction: parseOnlineAction,
    start: (host, guest) => engine.start([host.setup, guest.setup], [{ kind: "human" }, { kind: "human" }]),
    view: (seat) => engine.views?.[seat],
    cards: engine.cards,
    visibleCardIds: visibleCardIds,
    rejection: engine.rejection,
    act: (seat, action) => engine.act(seat, action.index, action.stateId),
    concede: engine.concede,
    leave: engine.leave,
    renderTable: ({ view: seatView, onAct, ...props }) => (
      <FabTable view={seatView} onAct={(index) => onAct({ index, stateId: seatView.stateId })} {...props} />
    ),
  };

  return (
    <GameShell>
    <div className="flex-1 bg-[#1a1414] text-[#eee3dc]">
      {!playing && (
        <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#8c2a24]/50 px-4">
        <h1 className="inline-flex items-center gap-3 font-display text-2xl text-[#eee3dc]">
          <GameEmblem game="fab" size={36} />
          Flesh and Blood <span className="align-middle text-xs text-[#eee3dc]/70">{t("preview")}</span>
        </h1>
        <span className="w-12" />
        </header>
      )}
      {playing && (
        <GameHudMenu
          options=<GameReportButton game="fab" cards={reportCards} className="hover:bg-white/10" />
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
      {engine.status === "loading" && stage !== null && <GameLoading game="fab" label={t("loading")} />}

      {!playing && stage === null && (
        <GameStartPage
          game="fab"
          name="Flesh and Blood"
          accent="#ff8a7f"
          panel="#120d0d"
          onChoose={(choice) => {
            setStage(choice);
            if (choice !== "decks") setSetup((current) => (current ? { ...current, mode: choice } : current));
          }}
        />
      )}
      {!playing && stage !== null && <StartBack accent="#ff8a7f" onBack={() => setStage(null)} />}

      {engine.status === "ready" && setup && !playing && stage !== null && stage !== "decks" && (
        <form
          className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-4"
          onSubmit={(event) => {
            event.preventDefault();
            void startMatch();
          }}
        >
          <fieldset className="flex gap-2">
            <legend className="mb-2 text-sm text-[#ff8a7f]">{t("setup.mode")}</legend>
            {(["ai", "local", "online"] as const).map((mode) => (
              <label key={mode} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded border px-3 focus-within:ring-2 focus-within:ring-[#ff8a7f] ${setup.mode === mode ? "border-[#ff8a7f] bg-[#8c2a24]/30" : "border-[#8c2a24]"}`}>
                <input type="radio" name="mode" value={mode} checked={setup.mode === mode} onChange={() => setSetup({ ...setup, mode })} className="sr-only" />
                {mode === "online" ? tOnline("mode") : t(mode === "ai" ? "setup.vsAi" : "setup.sameDevice")}
              </label>
            ))}
          </fieldset>
          {(setup.mode === "online" ? ([0] as const) : ([0, 1] as const)).map((seat) => (
            <label key={seat} className="flex flex-col gap-1 text-sm">
              <span className="text-[#ff8a7f]">{t("setup.deckFor", { name: seat === 0 ? names.player_one : names.player_two })}</span>
              <select
                className={field}
                value={setup.deckIds[seat]}
                onChange={(event) => {
                  const deckIds: [string, string] = [...setup.deckIds];
                  deckIds[seat] = event.target.value;
                  setSetup({ ...setup, deckIds });
                }}
              >
                {groups.map(([hero, decks]) => (
                  <optgroup key={hero} label={hero}>
                    {decks.map((deck) => (
                      <option key={deck.id} value={deck.id}>{deck.name}</option>
                    ))}
                  </optgroup>
                ))}
                {legalSaved.length > 0 && (
                  <optgroup label={tDecks("saved")}>
                    {legalSaved.map((deck) => (
                      <option key={deck.id} value={`saved:${deck.id}`}>{deck.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          ))}
          {setup.mode === "ai" && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[#ff8a7f]">{t("setup.level")}</span>
              <select className={field} value={setup.level} onChange={(event) => setSetup({ ...setup, level: event.target.value as BotLevel })}>
                {LEVELS.map((level) => (
                  <option key={level} value={level}>{t(`setup.levels.${level}`)}</option>
                ))}
              </select>
            </label>
          )}
          <button type="submit" className="min-h-12 rounded bg-[#8c2a24] font-semibold text-[#eee3dc] hover:bg-[#a8332b]">{t("setup.start")}</button>
          <p className="text-xs text-[#eee3dc]/60">{t("setup.disclaimer")}</p>
        </form>
      )}

      {engine.status === "ready" && !playing && stage !== null && (
        <DeckShelf
          game="fab"
          check={engine.checkDeck}
          placeholder={tDecks("fabPlaceholder")}
          onChange={setSavedDecks}
          className="mx-auto mb-8 mt-6 max-w-xl border-[#8c2a24] text-[#eee3dc]"
        />
      )}

      {playing && setup?.mode === "online" && (
        <OnlineRoom game={online} name={names.player_one} onExit={() => setPlaying(false)} className="border-[#8c2a24] bg-[#120d0d]" />
      )}

      {playing && setup?.mode !== "online" && handoffTo && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#1a1414] px-4 text-center">
          <p className="font-display text-2xl text-[#ff8a7f]">{t("handoff.title", { name: names[handoffTo] })}</p>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setShownSeat(handoffTo);
              setHandoffTo(null);
            }}
            className="min-h-12 rounded bg-[#8c2a24] px-6 font-semibold text-[#eee3dc]"
          >
            {t("handoff.ready", { name: names[handoffTo] })}
          </button>
        </div>
      )}

      {playing && setup?.mode !== "online" && !view && engine.status === "ready" && <p className="mt-10 text-center" role="status">{t("shuffling")}</p>}
      {playing && setup?.mode !== "online" && view && !handoffTo && (
        <FabTable
          view={view}
          names={names}
          cards={engine.cards}
          rejection={engine.rejection}
          onAct={(index) => engine.act(shownSeat, index, view.stateId)}
          onConcede={() => engine.concede(shownSeat)}
        />
      )}
    </div>
    </GameShell>
  );
}
