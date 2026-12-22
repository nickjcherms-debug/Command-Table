import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { deleteDigimonDeck, loadSavedDecks, saveDigimonDeck, type SavedDigimonDeck } from "../../services/digimonDecks";
import { DigimonEngine } from "./engine/DigimonEngine";
import type { CardInfo, CardSearch, CardSearchResult, DeckCheck, Decklist, PrebuiltDeck } from "./engine/types";
import { CardFace } from "./table/CardFace";
import { colorHex } from "./table/colors";
import { GameShell } from "../../components/chrome/GameShell";

const COLORS = ["Red", "Blue", "Yellow", "Green", "Black", "Purple", "White"] as const;
const KINDS = ["Digimon", "Tamer", "Option", "DigiEgg"] as const;
const LEVELS = [2, 3, 4, 5, 6, 7] as const;
const PAGE = 60;

interface Draft extends Decklist {
  id: string;
  name: string;
}

const newId = () => (globalThis.crypto?.randomUUID?.() ?? `deck-${Date.now()}-${Math.random().toString(36).slice(2)}`);
const blankDraft = (name: string): Draft => ({ id: newId(), name, mainDeck: [], eggDeck: [] });

/** Card id → copies, in the order cards were first added. */
function countCopies(ids: readonly string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts];
}

/** Deck builder for Digimon: search, build, check, import/export and save (synced with the member backup). */
export function DigimonDecksPage() {
  const { t } = useTranslation("digimon");
  const [engine, setEngine] = useState<DigimonEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starters, setStarters] = useState<PrebuiltDeck[]>([]);
  const [saved, setSaved] = useState<SavedDigimonDeck[]>(() => loadSavedDecks());
  const [draft, setDraft] = useState<Draft>(() => blankDraft(t("decks.untitled")));
  const [dirty, setDirty] = useState(false);
  const [check, setCheck] = useState<DeckCheck | null>(null);
  const [cards, setCards] = useState<Record<string, CardInfo>>({});
  const [query, setQuery] = useState<CardSearch>({});
  const [results, setResults] = useState<CardSearchResult | null>(null);
  const [importText, setImportText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const created = new DigimonEngine();
    setEngine(created);
    created.decks().then(setStarters, (reason: unknown) => setError(String(reason instanceof Error ? reason.message : reason)));
    return () => created.terminate();
  }, []);

  // Search runs in the engine whenever the filters change; "More" appends the next page.
  useEffect(() => {
    if (!engine) return;
    let current = true;
    void engine.searchCards({ ...query, offset: 0, limit: PAGE }).then((found) => current && setResults(found));
    return () => {
      current = false;
    };
  }, [engine, query]);

  const loadMore = async () => {
    if (!engine || !results) return;
    const more = await engine.searchCards({ ...query, offset: results.cards.length, limit: PAGE });
    setResults({ total: more.total, cards: [...results.cards, ...more.cards] });
  };

  // The engine checks the deck after every change, and we fetch names and images for its cards.
  useEffect(() => {
    if (!engine) return;
    let current = true;
    void engine.checkDeck({ mainDeck: draft.mainDeck, eggDeck: draft.eggDeck }).then((result) => current && setCheck(result));
    const missing = [...new Set([...draft.mainDeck, ...draft.eggDeck])].filter((id) => !cards[id]);
    if (missing.length) void engine.cards(missing).then((found) => current && setCards((known) => ({ ...known, ...found })));
    return () => {
      current = false;
    };
  }, [engine, draft.mainDeck, draft.eggDeck, cards]);

  const edit = useCallback((change: (deck: Draft) => Draft) => {
    setDraft((deck) => change(deck));
    setDirty(true);
    setNotice(null);
  }, []);

  const add = (card: CardInfo) => {
    setCards((known) => ({ ...known, [card.cardId]: card }));
    const section = card.kinds.includes("DigiEgg") ? "eggDeck" : "mainDeck";
    edit((deck) => ({ ...deck, [section]: [...deck[section], card.cardId] }));
  };

  const remove = (section: "mainDeck" | "eggDeck", cardId: string) =>
    edit((deck) => {
      const index = deck[section].lastIndexOf(cardId);
      return index < 0 ? deck : { ...deck, [section]: deck[section].filter((_, i) => i !== index) };
    });

  const open = (deck: Draft) => {
    setDraft({ id: deck.id, name: deck.name, mainDeck: [...deck.mainDeck], eggDeck: [...deck.eggDeck] });
    setDirty(false);
    setNotice(null);
  };

  const save = async () => {
    if (!engine) return;
    const verdict = await engine.checkDeck(draft);
    setSaved(saveDigimonDeck({ ...draft, name: draft.name.trim() || t("decks.untitled"), legal: verdict.ok }));
    setDirty(false);
    setNotice(verdict.ok ? t("decks.savedLegal") : t("decks.savedNotLegal"));
  };

  const runImport = async () => {
    if (!engine || !importText.trim()) return;
    const imported = await engine.importDeck(importText);
    setDraft({ ...blankDraft(t("decks.imported")), mainDeck: imported.mainDeck, eggDeck: imported.eggDeck });
    setDirty(true);
    setImportText("");
    setNotice(t("decks.importResult", { count: imported.mainDeck.length + imported.eggDeck.length, skipped: imported.skipped, trimmed: imported.trimmed }));
  };

  const runExport = async () => {
    if (!engine) return;
    const text = await engine.exportDeck({ name: draft.name, mainDeck: draft.mainDeck, eggDeck: draft.eggDeck });
    await navigator.clipboard.writeText(text).then(
      () => setNotice(t("decks.exported")),
      () => setImportText(text),
    );
  };

  const sections = useMemo(
    () => (["eggDeck", "mainDeck"] as const).map((section) => ({ section, entries: countCopies(draft[section]) })),
    [draft],
  );

  const toggle = <K extends "colors" | "kinds" | "levels">(key: K, value: NonNullable<CardSearch[K]>[number]) =>
    setQuery((current) => {
      const list = (current[key] ?? []) as (typeof value)[];
      return { ...current, [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value] };
    });

  const chip = (active: boolean) =>
    `min-h-9 rounded border px-2.5 text-xs ${active ? "border-[#39ff88] bg-[#0f2a1c] text-[#d9ffe9]" : "border-[#1f3a2c] text-[#8fd1aa] hover:border-[#2f6b4c]"}`;

  return (
    <GameShell current="games">
    <div className="flex-1 bg-[#05080a] text-[#d9ffe9]">
      <header className="flex min-h-14 items-center justify-between gap-3 border-b border-[#1f3a2c] px-4">
        <Link to="/digimon" className="text-sm text-[#8fd1aa] no-underline hover:text-white">← {t("decks.backToPlay")}</Link>
        <h1 className="font-['JetBrains_Mono_Variable'] text-lg text-[#39ff88]">DIGIMON_ / {t("decks.title")}</h1>
        <span className="w-24" />
      </header>

      {error && <p role="alert" className="p-6 text-[#ffb3ad]">{t("engineError", { message: error })}</p>}

      <main className="grid gap-4 p-4 lg:grid-cols-[220px_minmax(0,1fr)_minmax(0,1.2fr)]">
        {/* Saved decks */}
        <nav aria-label={t("decks.yourDecks")} className="flex flex-col gap-2">
          <h2 className="text-sm uppercase tracking-wider text-[#8fd1aa]">{t("decks.yourDecks")}</h2>
          <button type="button" className="min-h-10 rounded border border-[#39ff88] text-sm" onClick={() => open(blankDraft(t("decks.untitled")))}>
            + {t("decks.newDeck")}
          </button>
          <label className="flex flex-col gap-1 text-xs text-[#8fd1aa]">
            {t("decks.copyStarter")}
            <select
              className="min-h-10 rounded border border-[#1f6b45] bg-[#06110c] px-2 text-sm text-[#d9ffe9]"
              value=""
              onChange={(event) => {
                const starter = starters.find((deck) => deck.deckId === event.target.value);
                if (starter) {
                  open({ ...blankDraft(starter.name), mainDeck: starter.mainDeck, eggDeck: starter.eggDeck });
                  setDirty(true);
                }
              }}
            >
              <option value="">—</option>
              {starters.map((deck) => (
                <option key={deck.deckId} value={deck.deckId}>{deck.name}</option>
              ))}
            </select>
          </label>
          <ul className="flex flex-col gap-1">
            {saved.map((deck) => (
              <li key={deck.id}>
                <button
                  type="button"
                  onClick={() => open(deck)}
                  aria-current={deck.id === draft.id ? "true" : undefined}
                  className={`flex w-full min-h-10 items-center justify-between gap-2 rounded border px-2 text-left text-sm ${deck.id === draft.id ? "border-[#39ff88]" : "border-[#1f3a2c] hover:border-[#2f6b4c]"}`}
                >
                  <span className="truncate">{deck.name}</span>
                  <span className={deck.legal ? "text-[#39ff88]" : "text-[#f2c230]"}>{deck.legal ? t("decks.legal") : t("decks.notLegalShort")}</span>
                </button>
              </li>
            ))}
            {saved.length === 0 && <li className="text-xs text-[#8fd1aa]">{t("decks.noneSaved")}</li>}
          </ul>
        </nav>

        {/* The deck being edited */}
        <section aria-labelledby="deck-h" className="flex flex-col gap-3">
          <h2 id="deck-h" className="sr-only">{t("decks.deck")}</h2>
          <input
            aria-label={t("decks.deckName")}
            value={draft.name}
            onChange={(event) => edit((deck) => ({ ...deck, name: event.target.value }))}
            className="min-h-11 rounded border border-[#1f6b45] bg-[#06110c] px-3 text-lg font-bold"
          />
          <p aria-live="polite" className={`rounded border px-3 py-2 text-sm ${check?.ok ? "border-[#1f6b45] text-[#7dffb4]" : "border-[#6b5a1f] text-[#ffe9a6]"}`}>
            {t("decks.counts", { main: check?.mainCount ?? draft.mainDeck.length, egg: check?.eggCount ?? draft.eggDeck.length })} ·{" "}
            {check?.ok ? t("decks.legalLong") : (check?.reason ?? t("decks.checking"))}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void save()} className="min-h-10 rounded bg-[#39ff88] px-4 font-bold text-[#05080a] hover:bg-[#7dffb4]">
              {dirty ? t("decks.save") : t("decks.saved")}
            </button>
            <button type="button" onClick={() => void runExport()} className="min-h-10 rounded border border-[#1f6b45] px-3 text-sm">{t("decks.export")}</button>
            {saved.some((deck) => deck.id === draft.id) && (
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm(t("decks.confirmDelete", { name: draft.name }))) return;
                  setSaved(deleteDigimonDeck(draft.id));
                  open(blankDraft(t("decks.untitled")));
                }}
                className="min-h-10 rounded border border-[#e5483d] px-3 text-sm text-[#ffb3ad]"
              >
                {t("decks.delete")}
              </button>
            )}
          </div>
          {notice && <p role="status" className="text-sm text-[#8fd1aa]">{notice}</p>}

          {sections.map(({ section, entries }) => (
            <div key={section}>
              <h3 className="mb-1 text-xs uppercase tracking-wider text-[#8fd1aa]">
                {section === "eggDeck" ? t("decks.eggDeck", { count: draft.eggDeck.length }) : t("decks.mainDeck", { count: draft.mainDeck.length })}
              </h3>
              <ul className="divide-y divide-[#13241b] rounded border border-[#1f3a2c]">
                {entries.map(([cardId, count]) => {
                  const info = cards[cardId];
                  const limit = check?.copyLimits[cardId];
                  return (
                    <li key={cardId} className="flex min-h-10 items-center gap-2 px-2 text-sm">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: colorHex(info?.colors[0]) }} aria-hidden="true" />
                      <span className="w-6 text-right font-bold">{count}</span>
                      <span className="min-w-0 flex-1 truncate">{info?.name ?? cardId}</span>
                      <span className="font-mono text-xs text-[#8fd1aa]">{cardId}</span>
                      <button type="button" aria-label={t("decks.removeOne", { name: info?.name ?? cardId })} onClick={() => remove(section, cardId)} className="h-8 w-8 rounded border border-[#1f3a2c]">−</button>
                      <button
                        type="button"
                        aria-label={t("decks.addOne", { name: info?.name ?? cardId })}
                        disabled={(limit !== undefined && count >= limit) || !info}
                        onClick={() => info && add(info)}
                        className="h-8 w-8 rounded border border-[#1f3a2c] disabled:opacity-40"
                      >
                        +
                      </button>
                    </li>
                  );
                })}
                {entries.length === 0 && <li className="px-2 py-2 text-xs text-[#8fd1aa]">{t("decks.emptySection")}</li>}
              </ul>
            </div>
          ))}

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-[#8fd1aa]">{t("decks.importLabel")}</span>
            <textarea
              value={importText}
              onChange={(event) => setImportText(event.target.value)}
              rows={4}
              placeholder={t("decks.importPlaceholder")}
              className="rounded border border-[#1f6b45] bg-[#06110c] p-2 font-mono text-xs"
            />
          </label>
          <button type="button" onClick={() => void runImport()} disabled={!importText.trim()} className="min-h-10 self-start rounded border border-[#39ff88] px-3 text-sm disabled:opacity-40">
            {t("decks.import")}
          </button>
        </section>

        {/* Card search */}
        <section aria-labelledby="search-h" className="flex flex-col gap-3">
          <h2 id="search-h" className="text-sm uppercase tracking-wider text-[#8fd1aa]">{t("decks.searchTitle")}</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              aria-label={t("decks.searchLabel")}
              placeholder={t("decks.searchPlaceholder")}
              value={query.text ?? ""}
              onChange={(event) => setQuery((current) => ({ ...current, text: event.target.value }))}
              className="min-h-10 min-w-0 flex-1 rounded border border-[#1f6b45] bg-[#06110c] px-3"
            />
            <input
              aria-label={t("decks.setLabel")}
              placeholder={t("decks.setPlaceholder")}
              value={query.set ?? ""}
              onChange={(event) => setQuery((current) => ({ ...current, set: event.target.value.trim() || undefined }))}
              className="min-h-10 w-24 rounded border border-[#1f6b45] bg-[#06110c] px-2 uppercase"
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("decks.colors")}>
            {COLORS.map((color) => (
              <button key={color} type="button" aria-pressed={query.colors?.includes(color) ?? false} onClick={() => toggle("colors", color)} className={chip(query.colors?.includes(color) ?? false)}>
                <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: colorHex(color) }} aria-hidden="true" />
                {t(`decks.color.${color}`)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("decks.kinds")}>
            {KINDS.map((kind) => (
              <button key={kind} type="button" aria-pressed={query.kinds?.includes(kind) ?? false} onClick={() => toggle("kinds", kind)} className={chip(query.kinds?.includes(kind) ?? false)}>
                {t(`decks.kind.${kind}`)}
              </button>
            ))}
            {LEVELS.map((level) => (
              <button key={level} type="button" aria-pressed={query.levels?.includes(level) ?? false} onClick={() => toggle("levels", level)} className={chip(query.levels?.includes(level) ?? false)}>
                Lv.{level}
              </button>
            ))}
          </div>
          <p className="text-xs text-[#8fd1aa]" aria-live="polite">{results ? t("decks.resultCount", { count: results.total }) : t("decks.searching")}</p>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
            {results?.cards.map((card) => (
              <li key={card.cardId}>
                <button type="button" onClick={() => add(card)} aria-label={t("decks.addOne", { name: `${card.name} ${card.cardId}` })} className="group flex w-full flex-col items-center gap-1 rounded p-1 hover:bg-[#0d1f16]">
                  <CardFace info={card} width={92} />
                  <span className="w-full truncate text-center text-[11px] text-[#8fd1aa] group-hover:text-white">{card.cardId}</span>
                </button>
              </li>
            ))}
          </ul>
          {results && results.cards.length < results.total && (
            <button type="button" onClick={() => void loadMore()} className="min-h-10 rounded border border-[#1f6b45] text-sm">{t("decks.more")}</button>
          )}
        </section>
      </main>
    </div>
    </GameShell>
  );
}
