import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { DEFAULT_DECK, OPPONENT_DECK } from "./data/catalog";
import { useOnePieceCatalog } from "./data/useOnePieceCatalog";
import { exportDeckText, importDeckText } from "./data/deckCodec";
import type { DeckImportError } from "./data/deckCodec";
import { assessDeck, CARD_MAP, searchCatalog } from "./data/catalogProvider";
import { OnePieceEngine } from "./engine/OnePieceEngine";
import type { CardDefinition, Color, DeckList, GameAction, GameSnapshot, Seat } from "./engine/types";
import { useHubTableLayout } from "../shared/useHubTableLayout";
import { actionText } from "./table/actionText";
import { DonZones, OnePieceArcanaTable } from "./table/OnePieceArcanaTable";
import { GameEmblem } from "../../components/brand/Emblems";
import { GameShell } from "../../components/chrome/GameShell";
import { GameReportButton } from "../shared/report/GameReportButton";
import { GameStartPage } from "../shared/start/GameStartPage";
import { reportableCards } from "../shared/report/reportableCards";
import { DeckShelf } from "../shared/decks/DeckShelf";
import type { DeckCheckResult } from "../shared/decks/types";

const SAVE_KEY = "commandtable.onepiece.deck.v1";
function loadDeck(): DeckList {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return structuredClone(DEFAULT_DECK);
    const value = JSON.parse(raw) as DeckList;
    if (!value || !value.cards || typeof value.cards !== "object" || Array.isArray(value.cards)) return structuredClone(DEFAULT_DECK);
    return value;
  } catch { return structuredClone(DEFAULT_DECK); }
}
function cardTone(card: CardDefinition) {
  const color = card.colors[0];
  return color === "Red" ? "from-red-950 to-orange-950 border-red-500/40" : "from-blue-950 to-cyan-950 border-cyan-500/40";
}
export function OnePiecePage() {
  const { t } = useTranslation("onepiece");
  const { t: tDecks } = useTranslation("decks");
  const [page, setPage] = useState<"start" | "builder" | "table">("start");
  const [deck, setDeck] = useState<DeckList>(loadDeck);
  const [deckText, setDeckText] = useState("");
  const [deckImportErrors, setDeckImportErrors] = useState<DeckImportError[]>([]);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("All");
  const [color, setColor] = useState<Color | "All" | "Multicolor">("All");
  const [firstSeat, setFirstSeat] = useState<Seat>(0);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  const engine = useRef<OnePieceEngine | null>(null);
  const { arcana, toggle: toggleLayout } = useHubTableLayout();
  const assessment = useMemo(() => assessDeck(deck), [deck]);
  const catalog = useOnePieceCatalog();
  const cards = useMemo(() => searchCatalog({ query, type: type as "All" | CardDefinition["type"], color }, catalog), [query, type, color, catalog]);
  const leader = deck.leaderId ? CARD_MAP.get(deck.leaderId) : undefined;
  // The report picker lists the leader and the cards in the deck.
  const reportCards = reportableCards(
    Object.fromEntries([deck.leaderId, ...Object.keys(deck.cards)].flatMap((id) => {
      const card = id ? CARD_MAP.get(id) : undefined;
      return card ? [[card.id, card]] : [];
    })),
    (card) => ({ name: card.name, text: card.text }),
  );

  useEffect(() => { localStorage.setItem(SAVE_KEY, JSON.stringify(deck)); }, [deck]);
  useEffect(() => {
    const client = new OnePieceEngine();
    engine.current = client;
    return () => {
      client.terminate();
      if (engine.current === client) engine.current = null;
    };
  }, []);

  const setCopies = (cardId: string, value: number) => setDeck((current) => {
    const cards = { ...current.cards };
    if (value <= 0) delete cards[cardId];
    else cards[cardId] = value;
    return { ...current, cards };
  });
  const add = (card: CardDefinition) => {
    if (card.type === "Leader") { setDeck((current) => ({ ...current, leaderId: card.id })); return; }
    setCopies(card.id, (deck.cards[card.id] ?? 0) + 1);
  };
  const importText = () => {
    const result = importDeckText(deckText, catalog);
    setDeck(result.deck);
    setDeckImportErrors(result.errors);
  };
  const copyText = async () => {
    const text = exportDeckText(deck, catalog);
    setDeckText(text);
    try { await navigator.clipboard.writeText(text); } catch { setDeckImportErrors([{ code: "clipboardUnavailable" }]); }
  };
  // A saved or pasted list, read and checked the way the builder reads its own deck.
  const checkDeckText = async (text: string): Promise<DeckCheckResult> => {
    const result = importDeckText(text, catalog);
    const checked = assessDeck(result.deck);
    return {
      ok: result.errors.length === 0 && checked.valid,
      cards: checked.mainCount,
      errors: [
        ...result.errors.map((error) => t(`deckImportErrors.${error.code}`, { line: error.line })),
        ...checked.issues.map((issue) => t(`validation.${issue.code}`, { cardId: issue.cardId, count: issue.count })),
      ],
      unimplemented: checked.unsupportedCardIds,
    };
  };
  const startMatch = async () => {
    const client = engine.current;
    if (!client) return;
    try {
      setEngineError(null);
      const next = await client.start([deck, structuredClone(OPPONENT_DECK)], firstSeat);
      setSnapshot(next);
      setPage("table");
    } catch (error) {
      setSnapshot(null);
      setEngineError(error instanceof Error ? error.message : String(error));
    }
  };
  const dispatch = (action: GameAction) => {
    const client = engine.current;
    if (!client) return;
    void client.submit(action).then(setSnapshot).catch((error: unknown) => {
      setEngineError(error instanceof Error ? error.message : String(error));
    });
  };

  const current = snapshot?.players[snapshot.activeSeat];
  const actions = snapshot?.legalActions ?? [];
  const cardById = (id: string) => CARD_MAP.get(id);

  return (
    <GameShell>
    <div className="flex-1 bg-[#090d14] text-slate-100">
      <header className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-800 bg-slate-950/80 px-3 py-2 sm:px-5">
        <h1 className="inline-flex items-center gap-3 font-black tracking-wider text-amber-200">
          <GameEmblem game="onepiece" size={36} />{t("title")}</h1>
        <span className="rounded-full border border-amber-700/60 px-2.5 py-1 text-[10px] uppercase tracking-widest text-amber-200">{t("preview")}</span>
        {engineError && <span role="alert" className="max-w-sm truncate text-xs text-red-300">{t("engineError", { message: engineError })}</span>}
        <nav className="flex w-full min-w-0 flex-wrap items-center justify-center gap-1 sm:ml-auto sm:w-auto sm:gap-2">
          <GameReportButton game="onepiece" cards={reportCards} className="text-slate-300" />
          <button type="button" onClick={() => setPage("builder")} className={`min-h-11 rounded-lg px-2 py-2 text-sm sm:px-3 ${page === "builder" ? "bg-slate-800 text-white" : "text-slate-400"}`}>{t("builder")}</button>
          <button type="button" onClick={() => setPage("table")} className={`min-h-11 rounded-lg px-2 py-2 text-sm sm:px-3 ${page === "table" ? "bg-slate-800 text-white" : "text-slate-400"}`}>{t("table")}</button>
        </nav>
      </header>

      {page === "start" ? (
        <GameStartPage game="onepiece" name={t("title")} accent="#fcd34d" panel="#0f172a" available={["ai", "decks"]} onChoose={(choice) => setPage(choice === "ai" ? "table" : "builder")} />
      ) : page === "builder" ? (
        <main className="mx-auto max-w-[1440px] p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="text-2xl font-bold">{t("heading")}</h2><p className="mt-1 text-sm text-slate-400">{t("source")}</p></div>
            <div className="max-w-xl rounded-lg border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-100">{t("dataNotice")} <a href="https://en.onepiece-cardgame.com/cardlist/" target="_blank" rel="noreferrer" className="ml-1 underline underline-offset-2">{t("officialDatabaseLink")}</a></div>
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
              <div className="flex flex-wrap gap-2 border-b border-slate-800 p-3">
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-amber-500" />
                <select value={type} onChange={(e) => setType(e.target.value)} aria-label={t("type")} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
                  {(["All", "Leader", "Character", "Event", "Stage"] as const).map((entry) => {
                    const label = entry === "All" ? "allTypes" : entry === "Leader" ? "leader" : entry === "Character" ? "character" : entry === "Event" ? "event" : "stage";
                    return <option key={entry} value={entry}>{t(label)}</option>;
                  })}
                </select>
                <select value={color} onChange={(e) => setColor(e.target.value as Color | "All" | "Multicolor")} aria-label={t("colorFilter")} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
                  {(["All", "Red", "Green", "Blue", "Purple", "Black", "Yellow", "Multicolor"] as const).map((entry) => <option key={entry} value={entry}>{entry === "All" ? t("allColors") : entry === "Multicolor" ? t("multicolor") : entry}</option>)}
                </select>
              </div>
              <div className="max-h-[70vh] overflow-y-auto p-2">
                {cards.map((card) => {
                  const quantity = deck.cards[card.id] ?? 0;
                  const isLeader = card.type === "Leader";
                  return (
                    <article key={card.id} className="grid grid-cols-[44px_minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-slate-800/70 px-2 py-3 last:border-0">
                      <div className={`grid h-[54px] w-10 place-items-center rounded-md border bg-gradient-to-br ${cardTone(card)} text-lg font-black`}>{card.colors[0]?.slice(0, 1) ?? "?"}</div>
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{card.name}</div>
                        <div className="text-xs text-slate-400">{card.id} · {card.colors.join(" / ")} · {card.type}</div>
                        <div className="mt-0.5 text-xs text-slate-500">{card.type === "Leader" ? t("power", { power: card.power }) : `${card.cost} DON!! · ${t("power", { power: card.power })} · ${card.counter ? `+${card.counter} Counter` : "—"}`} {card.keywords.length > 0 && <span className="text-amber-200">· {card.keywords.join(" · ")}</span>}</div>
                      </div>
                      <span className="rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-300">{isLeader ? `${card.life} Life` : `${card.cost} DON!!`}</span>
                      <button type="button" onClick={() => add(card)} className="min-w-16 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm hover:border-amber-400">{isLeader ? (deck.leaderId === card.id ? t("selectedLeader") : t("chooseLeader")) : `${quantity} · ${t("add")}`}</button>
                    </article>
                  );
                })}
              </div>
            </section>
            <aside className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex items-center justify-between"><h3 className="font-bold">{t("mainDeck")}</h3><span className={`text-sm font-bold ${assessment.mainCount === 50 ? "text-emerald-300" : "text-amber-300"}`}>{t("mainCount", { count: assessment.mainCount })}</span></div>
              {leader && <div className="mt-3 rounded-xl border border-amber-800/60 bg-amber-950/20 p-3"><div className="text-[10px] uppercase tracking-widest text-amber-300">{t("leader")}</div><div className="mt-1 font-bold">{leader.name}</div><div className="text-xs text-slate-400">{leader.id} · {leader.colors.join(" / ")} · {leader.life} Life</div></div>}
              {!leader && <div className="mt-3 rounded-xl border border-dashed border-slate-700 p-4 text-sm text-slate-400">{t("emptyDeck")}</div>}
              <div className="mt-3 max-h-72 overflow-y-auto">
                {Object.entries(deck.cards).map(([id, quantity]) => {
                  const card = CARD_MAP.get(id);
                  if (!card) return null;
                  return <div key={id} className="flex items-center gap-2 border-b border-slate-800 py-2 text-sm"><span className="min-w-0 flex-1 truncate">{card.name}</span><span className="text-xs text-slate-500">{id}</span><button type="button" aria-label={t("remove")} onClick={() => setCopies(id, quantity - 1)} className="h-8 w-8 rounded-md bg-slate-800">−</button><span className="w-4 text-center">{quantity}</span><button type="button" aria-label={t("add")} onClick={() => setCopies(id, quantity + 1)} className="h-8 w-8 rounded-md bg-slate-800">+</button></div>;
                })}
              </div>
              <div className="mt-3 space-y-1.5">
                {assessment.issues.length ? assessment.issues.map((issue, i) => <p key={`${issue.code}-${issue.cardId ?? ""}-${i}`} className="text-xs text-amber-200">• {t(`validation.${issue.code}`, { cardId: issue.cardId, count: issue.count })}</p>) : <p className="text-xs text-emerald-300">{t("validDeck")}</p>}
                {assessment.unsupportedCardIds.length > 0 && <p className="text-xs text-amber-200">{t("unsupportedPlaytest", { count: assessment.unsupportedCardIds.length })}</p>}
              </div>
              <div className="mt-4 border-t border-slate-800 pt-3">
                <label htmlFor="onepiece-deck-text" className="mb-1 block text-xs font-semibold text-slate-300">{t("deckTextLabel")}</label>
                <textarea id="onepiece-deck-text" value={deckText} onChange={(event) => setDeckText(event.target.value)} placeholder={t("deckTextPlaceholder")} rows={5} className="w-full resize-y rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs outline-none focus:border-amber-500" />
                <div className="mt-2 flex gap-2"><button type="button" onClick={importText} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{t("importDeck")}</button><button type="button" onClick={() => { setDeckText(exportDeckText(deck, catalog)); setDeckImportErrors([]); }} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{t("exportDeck")}</button><button type="button" onClick={copyText} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{t("copyDeck")}</button></div>
                {deckImportErrors.map((error, index) => <p key={`${error.code}-${index}`} className="mt-1 text-xs text-amber-200">{t(`deckImportErrors.${error.code}`, { line: error.line })}</p>)}
              </div>
              <p className="mt-3 text-xs text-slate-500">{t("donDeck")}</p>
              <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => setDeck({ leaderId: null, cards: {} })} className="rounded-lg border border-slate-700 px-3 py-2 text-sm">{t("clear")}</button><span className="self-center text-xs text-slate-500">{t("save")}</span></div>
              <button type="button" disabled={!assessment.playtestable} onClick={startMatch} className="mt-3 w-full rounded-lg bg-amber-300 px-4 py-3 font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">{t("playtest")}</button>
              {!assessment.valid && <p className="mt-2 text-xs text-slate-500">{t("needDeck")}</p>}
              <DeckShelf
                game="onepiece"
                check={checkDeckText}
                placeholder={tDecks("onepiecePlaceholder")}
                onChange={() => {}}
                currentText={() => exportDeckText(deck, catalog)}
                onUse={(saved) => {
                  const result = importDeckText(saved.text, catalog);
                  setDeck(result.deck);
                  setDeckImportErrors(result.errors);
                }}
                className="mt-4 border-slate-800 text-slate-100"
              />
            </aside>
          </div>
        </main>
      ) : (
        <main className="mx-auto max-w-[1440px] p-4 sm:p-6">
          {!snapshot || snapshot.status === "finished" ? (
            <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-7">
              {snapshot?.status === "finished" ? <h2 className="text-2xl font-bold text-amber-200">{t("winner", { number: (snapshot.winner ?? 0) + 1 })}</h2> : <h2 className="text-2xl font-bold">{t("matchSetup")}</h2>}
              <p className="mt-2 text-sm text-slate-400">{t("dataNotice")}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button type="button" onClick={() => setFirstSeat(0)} aria-pressed={firstSeat === 0} className={`rounded-lg border px-3 py-2 text-sm ${firstSeat === 0 ? "border-amber-400 bg-amber-950/40" : "border-slate-700"}`}>{t("firstPlayer")}</button>
                <button type="button" onClick={() => setFirstSeat(1)} aria-pressed={firstSeat === 1} className={`rounded-lg border px-3 py-2 text-sm ${firstSeat === 1 ? "border-amber-400 bg-amber-950/40" : "border-slate-700"}`}>{t("secondPlayer")}</button>
              </div>
              <button type="button" onClick={startMatch} disabled={!assessment.playtestable} className="mt-4 rounded-lg bg-amber-300 px-5 py-3 font-bold text-slate-950 disabled:opacity-40">{t("start")}</button>
              <button type="button" onClick={() => { setSnapshot(null); setPage("builder"); }} className="ml-2 rounded-lg border border-slate-700 px-4 py-3">{t("restart")}</button>
            </section>
          ) : arcana ? (
            <OnePieceArcanaTable snapshot={snapshot} dispatch={dispatch} cardById={cardById} t={t} onToggleLayout={toggleLayout} />
          ) : (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
              <section className="rounded-2xl border border-emerald-900 bg-[radial-gradient(ellipse_at_center,#17372c,#101b1d_70%,#111722)] p-3 sm:p-5">
                <div className="my-2 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-slate-950/30 p-3">
                  <BoardCard card={snapshot.players[snapshot.activeSeat === 0 ? 1 : 0].leader.card} power={snapshot.players[snapshot.activeSeat === 0 ? 1 : 0].leader.power} t={t} />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <strong>{snapshot.players[snapshot.activeSeat === 0 ? 1 : 0].name} · {t("leader")} · {t("life")} {snapshot.players[snapshot.activeSeat === 0 ? 1 : 0].lifeCount}</strong>
                    <DonZones player={snapshot.players[snapshot.activeSeat === 0 ? 1 : 0]} t={t} />
                    <span className="text-xs text-slate-300">
                      {t("hand")} {snapshot.players[snapshot.activeSeat === 0 ? 1 : 0].handCount} · {t("deck")} {snapshot.players[snapshot.activeSeat === 0 ? 1 : 0].deckCount} · {t("trash")} {snapshot.players[snapshot.activeSeat === 0 ? 1 : 0].trashCount}
                    </span>
                  </div>
                </div>
                <div className="min-h-36 rounded-xl border border-dashed border-emerald-900/70 p-3"><div className="mb-2 text-[10px] uppercase tracking-widest text-emerald-200/70">{t("characters")}</div><div className="flex flex-wrap gap-2">{snapshot.players[snapshot.activeSeat === 0 ? 1 : 0].characters.map(({ card, power }) => <BoardCard key={card.instanceId} card={card} power={power} t={t} />)}</div></div>
                <div className="my-4 h-5 border-b border-dashed border-slate-700/70" />
                <div className="min-h-36 rounded-xl border border-dashed border-emerald-900/70 p-3"><div className="mb-2 text-[10px] uppercase tracking-widest text-emerald-200/70">{t("characters")}</div><div className="flex flex-wrap gap-2">{current?.characters.map(({ card, power }) => <BoardCard key={card.instanceId} card={card} power={power} t={t} />)}</div></div>
                <div className="my-2 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-slate-950/30 p-3">
                  <BoardCard card={snapshot.players[snapshot.activeSeat].leader.card} power={snapshot.players[snapshot.activeSeat].leader.power} t={t} />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <strong>{snapshot.players[snapshot.activeSeat].name} · {t("leader")} · {t("life")} {snapshot.players[snapshot.activeSeat].lifeCount}</strong>
                    <DonZones player={snapshot.players[snapshot.activeSeat]} t={t} />
                    <span className="text-xs text-slate-300">
                      {t("hand")} {snapshot.players[snapshot.activeSeat].handCount} · {t("deck")} {snapshot.players[snapshot.activeSeat].deckCount} · {t("trash")} {snapshot.players[snapshot.activeSeat].trashCount}
                    </span>
                  </div>
                </div>
                {current?.hand && <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/40 p-3"><div className="mb-2 flex justify-between text-xs text-slate-400"><span>{t("hand")}</span><span>{t("deck")}: {current.deckCount} · {t("trash")}: {current.trashCount}</span></div><div className="flex flex-wrap gap-2">{current.hand.map((cardId, i) => { const card = cardById(cardId); return card ? <div key={`${cardId}-${i}`} className={`min-w-28 max-w-44 flex-1 rounded-lg border bg-gradient-to-br p-2 ${cardTone(card)}`}><div className="min-h-10 text-xs font-bold">{card.name}</div><div className="text-[10px] text-slate-300">{card.cost} DON!! · {t("power", { power: card.power })} · {card.counter ?? 0} Counter</div></div> : null; })}</div></div>}
              </section>
              <aside className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">{t("player", { number: snapshot.activeSeat + 1 })}</h2><span className="rounded-full bg-emerald-950 px-3 py-1 text-xs text-emerald-200">{t(`phase.${snapshot.phase}`, { turn: snapshot.turn })}</span></div>
                {snapshot.status === "setup" && <p className="mb-3 text-sm text-slate-400">{t("openingPrompt", { number: snapshot.activeSeat + 1 })}</p>}
                <div className="space-y-2">
                  {actions.map((action, i) => (
                    <ActionButton key={`${action.type}-${i}`} label={actionText(t, action, snapshot, cardById)} onClick={() => dispatch(action)} />
                  ))}
                </div>
                <div className="mt-5 border-t border-slate-800 pt-3"><h3 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-amber-200">{t("gameLog")}</h3><div className="max-h-64 space-y-1 overflow-y-auto">{snapshot.log.map((entry, i) => <p key={`${entry.key}-${i}`} className="border-b border-slate-800/60 py-1.5 text-xs text-slate-400">{t(`logs.${entry.key}`, { defaultValue: entry.key, ...entry.data })}</p>)}</div></div>
                <p className="mt-3 text-[11px] text-slate-500">{t("previewLimits")}</p>
                <button type="button" onClick={toggleLayout} className="mt-3 min-h-11 rounded-lg px-3 text-sm text-slate-400 hover:text-white">{t("layoutArcana")}</button>
              </aside>
            </div>
          )}
        </main>
      )}
    </div>
    </GameShell>
  );
}

function ActionButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-left text-sm hover:border-amber-400 hover:bg-slate-800">{label}</button>;
}
function BoardCard({ card, power, t }: { card: { instanceId: string; cardId: string; rested: boolean; attachedDon: number }; power: number; t: TFunction<"onepiece"> }) {
  const data = CARD_MAP.get(card.cardId);
  return <div className={`w-28 rounded-lg border bg-gradient-to-br p-2 ${data ? cardTone(data) : "border-slate-700 from-slate-800 to-slate-950"} ${card.rested ? "rotate-3 opacity-70" : ""}`}><div className="min-h-10 text-xs font-bold">{data?.name}</div><div className="text-[10px]">{t("power", { power })}</div><div className="text-[10px] text-slate-400">{card.rested ? t("rested") : t("active")} · DON!! {card.attachedDon}</div>{data?.keywords.map((keyword) => <div key={keyword} className="text-[9px] font-semibold text-amber-200">{keyword}</div>)}</div>;
}
