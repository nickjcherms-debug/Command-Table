import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";

import { loadSavedDecks } from "../../services/digimonDecks";
import { useMemberStore } from "../../stores/memberStore";
import type { BotDifficulty, PrebuiltDeck, Seat, SeatSetup } from "./engine/types";
import { seatToShow } from "./table/actions";
import { colorHex } from "./table/colors";
import { DigimonTable } from "./table/DigimonTable";
import { DigimonOnline } from "./online/DigimonOnline";
import { useDigimonMatch } from "./useDigimonMatch";
import { GameEmblem } from "../../components/brand/Emblems";
import { GameLoading } from "../../components/chrome/GameLoading";
import { GameShell } from "../../components/chrome/GameShell";
import { useMatchMusic } from "../shared/hud/cues";
import { useIsImmersive } from "../shared/hud/hudStore";
import { GameReportButton } from "../shared/report/GameReportButton";
import { GameStartPage, StartBack, type StartChoice } from "../shared/start/GameStartPage";
import { reportableCards } from "../shared/report/reportableCards";

type Mode = "ai" | "local" | "online";

const DIFFICULTIES: BotDifficulty[] = ["beginner", "casual", "standard", "expert", "master"];

interface Setup {
  mode: Mode;
  deckIds: [string, string];
  difficulty: BotDifficulty;
}

function DeckSelect({ id, label, decks, value, onChange }: { id: string; label: string; decks: PrebuiltDeck[]; value: string; onChange: (deckId: string) => void }) {
  const { t } = useTranslation("digimon");
  const own = decks.filter((deck) => deck.category === "saved");
  const starters = decks.filter((deck) => deck.category === "official-recipe");
  const others = decks.filter((deck) => deck.category !== "official-recipe" && deck.category !== "saved");
  const selected = decks.find((deck) => deck.deckId === value);
  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-sm">
      <span className="text-[#8fd1aa]">{label}</span>
      <div className="flex items-center gap-2">
        <span className="flex gap-0.5" aria-hidden="true">
          {(selected?.colors ?? []).map((color) => (
            <span key={color} style={{ background: colorHex(color) }} className="h-3 w-3 rounded-full" />
          ))}
        </span>
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-11 w-full rounded border border-[#1f6b45] bg-[#06110c] px-2 text-[#d9ffe9]"
        >
          {own.length > 0 && (
            <optgroup label={t("setup.yourSavedDecks")}>
              {own.map((deck) => (
                <option key={deck.deckId} value={deck.deckId}>{deck.name}</option>
              ))}
            </optgroup>
          )}
          <optgroup label={t("setup.starterDecks")}>
            {starters.map((deck) => (
              <option key={deck.deckId} value={deck.deckId}>{deck.name}</option>
            ))}
          </optgroup>
          <optgroup label={t("setup.metaDecks")}>
            {others.map((deck) => (
              <option key={deck.deckId} value={deck.deckId}>{`${deck.name} — ${deck.archetype}`}</option>
            ))}
          </optgroup>
        </select>
      </div>
    </label>
  );
}

export function DigimonPage() {
  const { t } = useTranslation("digimon");
  const memberName = useMemberStore((s) => s.member?.displayName) ?? "";
  const engine = useDigimonMatch();
  const reportCards = useMemo(
    () =>
      reportableCards(engine.cards, (card) => ({
        name: card.name,
        text: [card.effectText, card.inheritedEffectText, card.securityEffectText].filter(Boolean).join("\n") || null,
      })),
    [engine.cards],
  );
  // The member's legal saved decks (deck builder), offered alongside the prebuilt ones.
  const decks = useMemo<PrebuiltDeck[]>(
    () => [
      ...loadSavedDecks()
        .filter((deck) => deck.legal)
        .map((deck) => ({ deckId: `saved:${deck.id}`, name: deck.name, archetype: "", colors: [], category: "saved" as const, mainDeck: deck.mainDeck, eggDeck: deck.eggDeck })),
      ...engine.decks,
    ],
    [engine.decks],
  );
  const [setup, setSetup] = useState<Setup | null>(null);
  // null: the start page; otherwise the way to play the player picked there.
  const [stage, setStage] = useState<Exclude<StartChoice, "decks"> | null>(null);
  const navigate = useNavigate();
  const [playing, setPlaying] = useState(false);
  const [shownSeat, setShownSeat] = useState<Seat>(0);
  const [handoffTo, setHandoffTo] = useState<Seat | null>(null);
  const [online, setOnline] = useState(false);
  useMatchMusic(playing || online);
  const [aiMatchId, setAiMatchId] = useState<string | undefined>();

  useEffect(() => {
    if (setup || engine.decks.length === 0) return;
    const starters = engine.decks.filter((deck) => deck.category === "official-recipe");
    const pool = starters.length >= 2 ? starters : engine.decks;
    setSetup({ mode: stage ?? "ai", deckIds: [pool[0]!.deckId, pool[1]?.deckId ?? pool[0]!.deckId], difficulty: "standard" });
  }, [engine.decks, setup, stage]);

  const names: [string, string] = useMemo(() => {
    if (setup?.mode === "local") return [t("setup.playerOne"), t("setup.playerTwo")];
    return [memberName || t("setup.playerOne"), t("setup.ai")];
  }, [setup?.mode, memberName, t]);

  const humanSeats = useMemo<Seat[]>(() => (setup?.mode === "local" ? [0, 1] : [0]), [setup?.mode]);

  const startMatch = async () => {
    if (!setup) return;
    const deckFor = (seat: Seat) => {
      const deck = decks.find((candidate) => candidate.deckId === setup.deckIds[seat])!;
      return { mainDeck: deck.mainDeck, eggDeck: deck.eggDeck };
    };
    const seats: [SeatSetup, SeatSetup] = [
      { kind: "human", name: names[0], deck: deckFor(0) },
      setup.mode === "local"
        ? { kind: "human", name: names[1], deck: deckFor(1) }
        : { kind: "bot", name: names[1], deck: deckFor(1), difficulty: setup.difficulty },
    ];
    setShownSeat(0);
    setHandoffTo(null);
    setAiMatchId(setup.mode === "ai" ? `digimon-ai-${Date.now()}` : undefined);
    setPlaying(true);
    await engine.start(seats);
  };

  const anyView = engine.match?.views[shownSeat] ?? engine.match?.views[0] ?? engine.match?.views[1];

  // Same device: when the engine starts waiting on the other person, cover the
  // table until they take the device, so neither sees the other's hand.
  useEffect(() => {
    if (!playing || setup?.mode !== "local" || !anyView || anyView.gameOver) return;
    const next = seatToShow(anyView, humanSeats, shownSeat);
    if (next !== shownSeat && handoffTo === null) setHandoffTo(next);
  }, [anyView, playing, setup?.mode, humanSeats, shownSeat, handoffTo]);

  const leave = async () => {
    await engine.leave();
    setPlaying(false);
  };

  const view = engine.match?.views[shownSeat];
  const immersive = useIsImmersive();

  return (
    <GameShell>
    <div className="flex flex-1 flex-col bg-[#05080a] text-[#d9ffe9]">
      {!immersive && <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#1f3a2c] px-4">
        <h1 className="inline-flex items-center gap-3 font-['JetBrains_Mono_Variable'] text-lg text-[#39ff88]">
          <GameEmblem game="digimon" size={36} />
          DIGIMON_
        </h1>
        {playing ? <GameReportButton game="digimon" cards={reportCards} className="text-[13px] text-[#39ff88]" /> : <span className="w-24" />}
      </header>}

      {engine.status === "loading" && stage !== null && <GameLoading game="digimon" label={t("loadingEngine")} />}
      {engine.status === "error" && <p role="alert" className="p-6 text-[#ffb3ad]">{t("engineError", { message: engine.error })}</p>}

      {engine.status === "ready" && online && setup && (
        <DigimonOnline
          engine={engine}
          name={names[0]}
          deck={(() => {
            const deck = decks.find((candidate) => candidate.deckId === setup.deckIds[0])!;
            return { mainDeck: deck.mainDeck, eggDeck: deck.eggDeck };
          })()}
          onExit={() => setOnline(false)}
        />
      )}

      {!playing && !online && stage === null && (
        <GameStartPage
          game="digimon"
          name="Digimon"
          accent="#39ff88"
          panel="#06110c"
          onChoose={(choice) => {
            if (choice === "decks") return navigate("/digimon/decks");
            setStage(choice);
            setSetup((current) => (current ? { ...current, mode: choice } : current));
          }}
        />
      )}
      {!playing && !online && stage !== null && <StartBack accent="#39ff88" onBack={() => setStage(null)} />}

      {engine.status === "ready" && !playing && !online && setup && stage !== null && (
        <main className="mx-auto flex max-w-2xl flex-col gap-5 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">{t("setup.heading")}</h2>
            <Link to="/digimon/decks" className="min-h-10 rounded border border-[#39ff88] px-3 py-2 text-sm text-[#d9ffe9] no-underline hover:bg-[#0f2a1c]">{t("decks.openBuilder")}</Link>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm text-[#8fd1aa]">{t("setup.mode")}</legend>
            {(["ai", "local", "online"] as const).map((mode) => (
              <label key={mode} className="flex min-h-11 items-center gap-2 rounded border border-[#1f3a2c] px-3">
                <input type="radio" name="mode" checked={setup.mode === mode} onChange={() => setSetup({ ...setup, mode })} />
                {mode === "ai" ? t("setup.vsAi") : mode === "local" ? t("setup.sameDevice") : t("setup.online")}
              </label>
            ))}
          </fieldset>
          <DeckSelect
            id="deck-0"
            label={setup.mode === "local" ? `${t("setup.playerOne")} — ${t("setup.yourDeck")}` : t("setup.yourDeck")}
            decks={decks}
            value={setup.deckIds[0]}
            onChange={(deckId) => setSetup({ ...setup, deckIds: [deckId, setup.deckIds[1]] })}
          />
          {setup.mode !== "online" && (
            <DeckSelect
              id="deck-1"
              label={setup.mode === "ai" ? t("setup.opponentDeck") : t("setup.playerTwoDeck")}
              decks={decks}
              value={setup.deckIds[1]}
              onChange={(deckId) => setSetup({ ...setup, deckIds: [setup.deckIds[0], deckId] })}
            />
          )}
          {setup.mode === "ai" && (
            <label htmlFor="difficulty" className="flex flex-col gap-1 text-sm">
              <span className="text-[#8fd1aa]">{t("setup.difficulty")}</span>
              <select
                id="difficulty"
                value={setup.difficulty}
                onChange={(event) => setSetup({ ...setup, difficulty: event.target.value as BotDifficulty })}
                className="min-h-11 rounded border border-[#1f6b45] bg-[#06110c] px-2"
              >
                {DIFFICULTIES.map((difficulty) => (
                  <option key={difficulty} value={difficulty}>{t(`setup.difficulties.${difficulty}`)}</option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={() => (setup.mode === "online" ? setOnline(true) : void startMatch())}
            className="min-h-12 rounded bg-[#39ff88] font-bold text-[#05080a] hover:bg-[#7dffb4]"
          >
            {setup.mode === "online" ? t("setup.playOnline") : t("setup.start")}
          </button>
        </main>
      )}

      {playing && handoffTo !== null && (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
          <h2 className="text-xl font-bold">{t("prompts.passDevice", { name: names[handoffTo] })}</h2>
          <button
            type="button"
            className="min-h-12 rounded bg-[#39ff88] px-5 font-bold text-[#05080a]"
            onClick={() => {
              setShownSeat(handoffTo);
              setHandoffTo(null);
            }}
          >
            {t("prompts.ready", { name: names[handoffTo] })}
          </button>
        </div>
      )}

      {playing && handoffTo === null && view && (
        <DigimonTable
          view={view}
          seat={shownSeat}
          decision={engine.match?.decisions[shownSeat]}
          cards={engine.cards}
          names={names}
          log={engine.match?.log ?? []}
          rejection={engine.match?.lastRejection?.seat === shownSeat ? engine.match.lastRejection : null}
          onDismissRejection={engine.clearRejection}
          submit={(intent) => engine.submit(shownSeat, intent)}
          onLeave={() => {
            void leave();
            setStage(null);
          }}
          onPlayAgain={() => void startMatch()}
          onNewSetup={() => void leave()}
          matchLog={engine.matchLog}
          historyMatchId={aiMatchId}
          menu={<GameReportButton game="digimon" cards={reportCards} className="hover:bg-white/10" />}
        />
      )}
    </div>
    </GameShell>
  );
}
