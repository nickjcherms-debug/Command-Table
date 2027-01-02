import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { GameEmblem } from "../../components/brand/Emblems";
import { GameLoading } from "../../components/chrome/GameLoading";
import { GameShell } from "../../components/chrome/GameShell";
import { loadGameDecks } from "../../services/gameDecks";
import { useMemberStore } from "../../stores/memberStore";
import { DeckShelf } from "../shared/decks/DeckShelf";
import { useMatchMusic } from "../shared/hud/cues";
import { OnlineRoom, type OnlineGame } from "../shared/online/OnlineRoom";
import { GameReportButton } from "../shared/report/GameReportButton";
import { reportableCards } from "../shared/report/reportableCards";
import { GameHudMenu } from "../shared/hud/MatchHud";
import { GameStartPage, StartBack, type StartChoice } from "../shared/start/GameStartPage";
import { DeckBuilder } from "./DeckBuilder";
import { loadDraftText } from "./data/draftDeck";
import type { BotLevel, CardInfo, PromptAnswer, Seat, SeatSetup, SeatView } from "./engine/types";
import { visibleCardIds } from "./engine/visible";
import { OnePieceTable } from "./table/OnePieceTable";
import { useOnePieceMatch } from "./useOnePieceMatch";

type Mode = "ai" | "local" | "online";

/** What a seat sends from either device: a listed action, or the answer to a question, for the table state it saw. */
type OnlineAction = { stateId: number } & ({ index: number } | { answer: PromptAnswer });

const isId = (value: unknown): value is string => typeof value === "string" && value.length <= 200;

/** Trust boundary for actions from another device; the engine refuses stale or illegal picks itself. */
const parseOnlineAction = (value: unknown): OnlineAction | null => {
  const a = value as { stateId?: unknown; index?: unknown; answer?: { optionId?: unknown; selectedIds?: unknown } } | null;
  if (!a || !Number.isInteger(a.stateId)) return null;
  const stateId = a.stateId as number;
  if (Number.isInteger(a.index) && (a.index as number) >= 0) return { stateId, index: a.index as number };
  const { optionId, selectedIds } = a.answer ?? {};
  if (isId(optionId)) return { stateId, answer: { optionId } };
  if (Array.isArray(selectedIds) && selectedIds.length <= 100 && selectedIds.every(isId)) return { stateId, answer: { selectedIds } };
  return null;
};
const LEVELS: BotLevel[] = ["easy", "normal", "hard"];
/** The deck open in the builder, offered next to the ready-made and saved ones. */
const DRAFT = "draft";

interface Setup {
  mode: Mode;
  deckIds: [string, string];
  level: BotLevel;
}

const field = "min-h-11 w-full rounded border border-[#d9b36c55] bg-[#15262f] px-2 text-[#fdf3df]";

export function OnePiecePage() {
  const { t } = useTranslation("onepiece");
  const { t: tOnline } = useTranslation("online");
  const memberName = useMemberStore((s) => s.member?.displayName) ?? "";
  const engine = useOnePieceMatch();
  const reportCards = useMemo(() => reportableCards(engine.cards, (card) => ({ name: card.name, text: card.text })), [engine.cards]);
  const { t: tDecks } = useTranslation("decks");
  const [savedDecks, setSavedDecks] = useState(() => loadGameDecks("onepiece"));
  const legalSaved = savedDecks.filter((deck) => deck.legal);
  // A saved deck is offered under a prefixed id and played as its pasted list.
  const deckValue = (id: string) => (id.startsWith("saved:") ? (legalSaved.find((deck) => `saved:${deck.id}` === id)?.text ?? "") : id === DRAFT ? draft : id);
  // The builder's deck, when the engine accepts it.
  const [draft, setDraft] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  // null: the start page; otherwise the way to play the player picked there.
  const [stage, setStage] = useState<StartChoice | null>(null);
  const [playing, setPlaying] = useState(false);
  useMatchMusic(playing);
  const [shownSeat, setShownSeat] = useState<Seat>("player_one");
  const [handoffTo, setHandoffTo] = useState<Seat | null>(null);

  useEffect(() => {
    if (setup || engine.decks.length === 0) return;
    setSetup({ mode: stage && stage !== "decks" ? stage : "ai", deckIds: [engine.decks[0]!.id, (engine.decks[1] ?? engine.decks[0]!).id], level: "normal" });
  }, [engine.decks, setup, stage]);

  const { checkDeck } = engine;
  useEffect(() => {
    if (engine.status !== "ready" || stage === null || stage === "decks") return;
    const text = loadDraftText();
    if (text) checkDeck(text).then((verdict) => setDraft(verdict.ok ? text : ""), () => setDraft(""));
    else setDraft("");
  }, [engine.status, stage, checkDeck]);

  const names: Record<Seat, string> = useMemo(
    () =>
      setup?.mode === "local"
        ? { player_one: t("match.setup.playerOne"), player_two: t("match.setup.playerTwo") }
        : { player_one: memberName || t("match.setup.playerOne"), player_two: t("match.setup.ai") },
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
    protocol: "onepiece-2",
    setup: setup ? deckValue(setup.deckIds[0]) : "",
    parseSetup: (value) => (typeof value === "string" && value.length <= 20_000 ? value : null),
    parseAction: parseOnlineAction,
    start: (host, guest) => engine.start([host.setup, guest.setup], [{ kind: "human" }, { kind: "human" }]),
    view: (seat) => engine.views?.[seat],
    cards: engine.cards,
    visibleCardIds,
    rejection: engine.rejection,
    act: (seat, action) => ("answer" in action ? engine.answer(seat, action.answer, action.stateId) : engine.act(seat, action.index, action.stateId)),
    concede: engine.concede,
    leave: engine.leave,
    renderTable: ({ view: seatView, onAct, ...props }) => (
      <OnePieceTable view={seatView} onAct={(index) => onAct({ index, stateId: seatView.stateId })} onAnswer={(answer) => onAct({ answer, stateId: seatView.stateId })} {...props} />
    ),
  };

  return (
    <GameShell>
    <div className="flex-1 bg-[#0f1c24] text-[#fdf3df]">
      {!playing && (
        <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#8a5a1c]/50 px-4">
        <h1 className="inline-flex items-center gap-3 font-display text-2xl text-[#fdf3df]">
          <GameEmblem game="onepiece" size={36} />
          {t("title")} <span className="align-middle text-xs text-[#fdf3df]/70">{t("preview")}</span>
        </h1>
        <span className="w-12" />
        </header>
      )}
      {playing && (
        <GameHudMenu
          options=<GameReportButton game="onepiece" cards={reportCards} className="hover:bg-white/10" />
          onConcede={setup?.mode !== "online" && view ? () => engine.concede(shownSeat) : undefined}
          onMainMenu={() => {
            void leave();
            setStage(null);
          }}
        />
      )}

      {engine.status === "error" && (
        <p role="alert" className="mx-auto mt-8 max-w-xl rounded bg-red-900/60 p-4">{t("match.engineError", { error: engine.error })}</p>
      )}
      {engine.status === "loading" && stage !== null && stage !== "decks" && <GameLoading game="onepiece" label={t("match.loading")} />}

      {!playing && stage === null && (
        <GameStartPage
          game="onepiece"
          name={t("title")}
          accent="#f2b632"
          panel="#15262f"
          onChoose={(choice) => {
            setStage(choice);
            if (choice !== "decks") setSetup((current) => (current ? { ...current, mode: choice } : current));
          }}
        />
      )}
      {!playing && stage !== null && <StartBack accent="#f2b632" onBack={() => setStage(null)} />}

      {engine.status === "ready" && setup && !playing && stage !== null && stage !== "decks" && (
        <form
          className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-4"
          onSubmit={(event) => {
            event.preventDefault();
            void startMatch();
          }}
        >
          <fieldset className="flex gap-2">
            <legend className="mb-2 text-sm text-[#f2b632]">{t("match.setup.mode")}</legend>
            {(["ai", "local", "online"] as const).map((mode) => (
              <label key={mode} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded border px-3 focus-within:ring-2 focus-within:ring-[#f2b632] ${setup.mode === mode ? "border-[#f2b632] bg-[#8a5a1c]/30" : "border-[#8a5a1c]"}`}>
                <input type="radio" name="mode" value={mode} checked={setup.mode === mode} onChange={() => setSetup({ ...setup, mode })} className="sr-only" />
                {mode === "online" ? tOnline("mode") : t(mode === "ai" ? "match.setup.vsAi" : "match.setup.sameDevice")}
              </label>
            ))}
          </fieldset>
          {(setup.mode === "online" ? ([0] as const) : ([0, 1] as const)).map((seat) => (
            <label key={seat} className="flex flex-col gap-1 text-sm">
              <span className="text-[#f2b632]">{t("match.setup.deckFor", { name: seat === 0 ? names.player_one : names.player_two })}</span>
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
                  <option key={deck.id} value={deck.id}>{deck.name}</option>
                ))}
                {draft && <option value={DRAFT}>{t("match.setup.builderDeck")}</option>}
                {legalSaved.map((deck) => (
                  <option key={deck.id} value={`saved:${deck.id}`}>{deck.name}</option>
                ))}
              </select>
            </label>
          ))}
          {setup.mode === "ai" && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[#f2b632]">{t("match.setup.level")}</span>
              <select className={field} value={setup.level} onChange={(event) => setSetup({ ...setup, level: event.target.value as BotLevel })}>
                {LEVELS.map((level) => (
                  <option key={level} value={level}>{t(`match.setup.levels.${level}`)}</option>
                ))}
              </select>
            </label>
          )}
          <button type="submit" className="min-h-12 rounded bg-[#8a5a1c] font-semibold text-[#fdf3df] hover:bg-[#a87024]">{t("match.setup.start")}</button>
          <p className="text-xs text-[#fdf3df]/60">{t("match.setup.disclaimer")}</p>
        </form>
      )}

      {!playing && stage === "decks" && (
        <main className="w-full p-4 sm:px-[3vw] sm:py-6">
          <DeckBuilder check={checkDeck} onSavedChange={setSavedDecks} />
        </main>
      )}
      {engine.status === "ready" && !playing && stage !== null && stage !== "decks" && (
        <DeckShelf
          game="onepiece"
          check={checkDeck}
          placeholder={tDecks("onepiecePlaceholder")}
          onChange={setSavedDecks}
          className="mx-auto mb-8 mt-6 max-w-xl border-[#8a5a1c] text-[#fdf3df]"
        />
      )}

      {playing && setup?.mode === "online" && (
        <OnlineRoom game={online} name={names.player_one} onExit={() => setPlaying(false)} className="border-[#d9b36c55] bg-[#15262f]" />
      )}

      {playing && setup?.mode !== "online" && handoffTo && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#0f1c24] px-4 text-center">
          <p className="font-display text-2xl text-[#f2b632]">{t("match.handoff.title", { name: names[handoffTo] })}</p>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setShownSeat(handoffTo);
              setHandoffTo(null);
            }}
            className="min-h-12 rounded bg-[#8a5a1c] px-6 font-semibold text-[#fdf3df]"
          >
            {t("match.handoff.ready", { name: names[handoffTo] })}
          </button>
        </div>
      )}

      {playing && setup?.mode !== "online" && !view && engine.status === "ready" && <p className="mt-10 text-center" role="status">{t("match.shuffling")}</p>}
      {playing && setup?.mode !== "online" && view && !handoffTo && (
        <OnePieceTable
          view={view}
          names={names}
          cards={engine.cards}
          rejection={engine.rejection}
          onAct={(index) => engine.act(shownSeat, index, view.stateId)}
          onAnswer={(answer) => engine.answer(shownSeat, answer, view.stateId)}
          onConcede={() => engine.concede(shownSeat)}
        />
      )}
    </div>
    </GameShell>
  );
}
