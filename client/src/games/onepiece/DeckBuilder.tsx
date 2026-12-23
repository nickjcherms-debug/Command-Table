import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { DeckShelf } from "../shared/decks/DeckShelf";
import type { DeckCheckResult } from "../shared/decks/types";
import { assessDeck, CARD_MAP, searchCatalog } from "./data/catalogProvider";
import { exportDeckText, importDeckText, type DeckImportError } from "./data/deckCodec";
import { loadDeck, saveDeck } from "./data/draftDeck";
import type { CardDefinition, Color, DeckList } from "./data/types";
import { useOnePieceCatalog } from "./data/useOnePieceCatalog";

/** Rows drawn at once; searching narrows the rest. */
const SHOWN = 200;

function cardTone(card: CardDefinition) {
  const color = card.colors[0];
  return color === "Red" ? "from-red-950 to-orange-950 border-red-500/40" : "from-blue-950 to-cyan-950 border-cyan-500/40";
}

/** Builds a deck from the card list; `check` is the match engine's own verdict on a list. */
export function DeckBuilder({ check, onSavedChange }: { check: (text: string) => Promise<DeckCheckResult>; onSavedChange: Parameters<typeof DeckShelf>[0]["onChange"] }) {
  const { t } = useTranslation("onepiece");
  const { t: tDecks } = useTranslation("decks");
  const [deck, setDeck] = useState<DeckList>(loadDeck);
  const [deckText, setDeckText] = useState("");
  const [deckImportErrors, setDeckImportErrors] = useState<DeckImportError[]>([]);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("All");
  const [color, setColor] = useState<Color | "All" | "Multicolor">("All");
  const [notInEngine, setNotInEngine] = useState<string[]>([]);
  const catalog = useOnePieceCatalog();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- assessDeck reads the loaded catalog
  const assessment = useMemo(() => assessDeck(deck), [deck, catalog]);
  const cards = useMemo(() => searchCatalog({ query, type: type as "All" | CardDefinition["type"], color }, catalog), [query, type, color, catalog]);
  const leader = deck.leaderId ? CARD_MAP.get(deck.leaderId) : undefined;

  useEffect(() => saveDeck(deck), [deck]);
  // Once the deck meets the rules, ask the engine which of its cards it can't play.
  useEffect(() => {
    setNotInEngine([]);
    if (!assessment.valid) return;
    let live = true;
    check(exportDeckText(deck, catalog)).then((verdict) => live && setNotInEngine(verdict.unimplemented ?? []), () => {});
    return () => {
      live = false;
    };
  }, [assessment.valid, deck, catalog, check]);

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
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-2xl font-bold">{t("heading")}</h2></div>
      <a href="https://en.onepiece-cardgame.com/cardlist/" target="_blank" rel="noreferrer" className="text-sm text-amber-200 underline underline-offset-2">{t("officialDatabaseLink")}</a>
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
          {cards.length > SHOWN && <p className="px-2 pt-1 text-xs text-slate-400">{t("showing", { shown: SHOWN, total: cards.length })}</p>}
            {catalog.length === 0 && <p className="p-4 text-sm text-slate-400">{t("noCards")}</p>}
          {cards.slice(0, SHOWN).map((card) => {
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
          {notInEngine.length > 0 && <p className="text-xs text-amber-200">{t("notInEngine", { cards: notInEngine.map((id) => CARD_MAP.get(id)?.name ?? id).join(", ") })}</p>}
        </div>
        <div className="mt-4 border-t border-slate-800 pt-3">
          <label htmlFor="onepiece-deck-text" className="mb-1 block text-xs font-semibold text-slate-300">{t("deckTextLabel")}</label>
          <textarea id="onepiece-deck-text" value={deckText} onChange={(event) => setDeckText(event.target.value)} placeholder={t("deckTextPlaceholder")} rows={5} className="w-full resize-y rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs outline-none focus:border-amber-500" />
          <div className="mt-2 flex gap-2"><button type="button" onClick={importText} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{t("importDeck")}</button><button type="button" onClick={() => { setDeckText(exportDeckText(deck, catalog)); setDeckImportErrors([]); }} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{t("exportDeck")}</button><button type="button" onClick={copyText} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{t("copyDeck")}</button></div>
          {deckImportErrors.map((error, index) => <p key={`${error.code}-${index}`} className="mt-1 text-xs text-amber-200">{t(`deckImportErrors.${error.code}`, { line: error.line })}</p>)}
        </div>
        <p className="mt-3 text-xs text-slate-500">{t("donDeck")}</p>
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => setDeck({ leaderId: null, cards: {} })} className="rounded-lg border border-slate-700 px-3 py-2 text-sm">{t("clear")}</button><span className="self-center text-xs text-slate-500">{t("save")}</span></div>
        <DeckShelf
          game="onepiece"
          check={check}
          placeholder={tDecks("onepiecePlaceholder")}
          onChange={onSavedChange}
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
    </div>
  );
}
