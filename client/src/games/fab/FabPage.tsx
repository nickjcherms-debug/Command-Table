import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { loadHubDecks, type SavedHubDeck } from "../../services/hubDecks";
import { useMemberStore } from "../../stores/memberStore";
import type { BotLevel, CustomDeck, DeckSpec, PrebuiltDeck, Seat, SeatSetup } from "./engine/types";
import { FabTable } from "./table/FabTable";
import { useFabMatch } from "./useFabMatch";

type Mode = "ai" | "local";
const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

interface Setup {
  mode: Mode;
  /** "prebuilt:<id>" or "saved:<id>" per seat. */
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
  const memberName = useMemberStore((s) => s.member?.displayName) ?? "";
  const engine = useFabMatch();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [playing, setPlaying] = useState(false);
  const [shownSeat, setShownSeat] = useState<Seat>("player_one");
  const [handoffTo, setHandoffTo] = useState<Seat | null>(null);
  const groups = useMemo(() => byHero(engine.decks), [engine.decks]);
  const [saved] = useState<SavedHubDeck[]>(() => loadHubDecks("fab"));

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
  };

  const view = engine.views?.[shownSeat];

  return (
    <div className="min-h-screen bg-[#1a1414] text-[#eee3dc]">
      <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#8c2a24]/50 px-4">
        <Link to="/" className="text-sm text-[#ff8a7f] no-underline hover:text-white">← {t("backToHub")}</Link>
        <h1 className="font-display text-2xl text-[#eee3dc]">
          Flesh and Blood <span className="align-middle text-xs text-[#eee3dc]/70">{t("preview")}</span>
        </h1>
        {playing ? (
          <button type="button" onClick={() => void leave()} className="min-h-11 text-sm text-[#ff8a7f] hover:text-white">{t("leave")}</button>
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
            <legend className="mb-2 text-sm text-[#ff8a7f]">{t("setup.mode")}</legend>
            {(["ai", "local"] as const).map((mode) => (
              <label key={mode} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded border px-3 focus-within:ring-2 focus-within:ring-[#ff8a7f] ${setup.mode === mode ? "border-[#ff8a7f] bg-[#8c2a24]/30" : "border-[#8c2a24]"}`}>
                <input type="radio" name="mode" value={mode} checked={setup.mode === mode} onChange={() => setSetup({ ...setup, mode })} className="sr-only" />
                {t(mode === "ai" ? "setup.vsAi" : "setup.sameDevice")}
              </label>
            ))}
          </fieldset>
          {([0, 1] as const).map((seat) => (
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
                {saved.length > 0 && (
                  <optgroup label={t("setup.yourDecks")}>
                    {saved.map((deck) => (
                      <option key={deck.id} value={`saved:${deck.id}`}>
                        {deck.favorite ? "★ " : ""}{deck.name}{deck.legal ? "" : ` (${t("decks.notLegal")})`}
                      </option>
                    ))}
                  </optgroup>
                )}
                {groups.map(([hero, decks]) => (
                  <optgroup key={hero} label={hero}>
                    {decks.map((deck) => (
                      <option key={deck.id} value={`prebuilt:${deck.id}`}>{deck.name}</option>
                    ))}
                  </optgroup>
                ))}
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
          <Link to="/fab/decks" className="flex min-h-11 items-center justify-center rounded border border-[#8c2a24] text-sm text-[#eee3dc] no-underline hover:bg-[#8c2a24]/30">{t("setup.buildDecks")}</Link>
          <p className="text-xs text-[#eee3dc]/60">{t("setup.disclaimer")}</p>
        </form>
      )}

      {playing && handoffTo && (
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

      {playing && !view && engine.status === "ready" && <p className="mt-10 text-center" role="status">{t("shuffling")}</p>}
      {playing && view && !handoffTo && (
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
  );
}
