import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { deleteHubDeck, loadHubDecks, newHubDeckId, saveHubDeck, type SavedHubDeck } from "../../../services/hubDecks";
import { ArchidektBuilder } from "../../shared/deckbuilder/ArchidektBuilder";
import { BuilderCardTile } from "../../shared/deckbuilder/BuilderCardTile";
import { FabEngine } from "../engine/FabEngine";
import type { CardInfo, CustomDeck, DeckCheck, FabFormat, PrebuiltDeck } from "../engine/types";
import { FAB_THEME } from "./theme";
import { changeCount, deckGroups, FAB_GROUPS, fitsHero, groupOf, heroIdentity, isHero, toBuilderCard, type FabGroup } from "./fabCards";



const FORMATS: FabFormat[] = ["classic-constructed", "silver-age"];
const SEARCH_LIMIT = 90;
const field = "min-h-11 w-full rounded border border-[#8c2a24] bg-[#120d0d] px-2 text-[#eee3dc]";
const button = "min-h-11 rounded border border-[#8c2a24] px-3 text-sm hover:bg-[#8c2a24]/30";
const primary = "min-h-11 rounded bg-[#8c2a24] px-4 text-sm font-semibold text-[#eee3dc] hover:bg-[#a8332b]";

interface Open {
  id: string;
  deck: CustomDeck;
  origin: SavedHubDeck["origin"];
  favorite: boolean;
}

/** Flesh and Blood decks: the saved list, and the Archidekt-style builder. */
export function FabDecksPage() {
  const { t } = useTranslation("fab");
  const engineRef = useRef<FabEngine | null>(null);
  const [cards, setCards] = useState<CardInfo[] | null>(null);
  const [prebuilt, setPrebuilt] = useState<PrebuiltDeck[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedHubDeck[]>(() => loadHubDecks("fab"));
  const [open, setOpen] = useState<Open | null>(null);
  const [check, setCheck] = useState<DeckCheck | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const engine = new FabEngine();
    engineRef.current = engine;
    Promise.all([engine.cards(), engine.decks()]).then(
      ([all, decks]) => {
        setCards(all);
        setPrebuilt(decks);
      },
      (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)),
    );
    return () => {
      engine.terminate();
      engineRef.current = null;
    };
  }, []);

  const byId = useMemo(() => new Map((cards ?? []).map((card) => [card.id, card])), [cards]);

  // The engine checks the deck after each change (debounced).
  useEffect(() => {
    if (!open || !engineRef.current) return;
    const deck = open.deck;
    const timer = setTimeout(() => {
      engineRef.current?.check(deck).then(setCheck, () => setCheck(null));
    }, 250);
    return () => clearTimeout(timer);
  }, [open]);

  const openDeck = (deck: CustomDeck, origin: SavedHubDeck["origin"], id = newHubDeckId(), favorite = false) => {
    setCheck(null);
    setNotice(null);
    setOpen({ id, deck, origin, favorite });
  };

  const save = () => {
    if (!open) return;
    setSaved(saveHubDeck({ id: open.id, game: "fab", name: open.deck.name || t("decks.untitled"), deck: open.deck, legal: check?.valid ?? false, favorite: open.favorite, origin: open.origin }));
    setNotice(t("decks.saved"));
  };

  if (error) return <p role="alert" className="m-8 rounded bg-red-900/60 p-4 text-[#eee3dc]">{t("engineError", { error })}</p>;
  if (!cards) return <p role="status" className="min-h-screen bg-[#1a1414] p-10 text-center text-[#eee3dc]">{t("loading")}</p>;

  if (open) {
    const hero = byId.get(open.deck.heroId);
    const problems = check ? [...check.issues, ...check.unresolved.map((name) => t("decks.unknownCard", { name })), ...check.unplayable.map((name) => t("decks.noRules", { name }))] : [];
    return (
      <ArchidektBuilder
        theme={FAB_THEME}
        name={open.deck.name}
        onRename={(name) => setOpen({ ...open, deck: { ...open.deck, name } })}
        face={hero ? toBuilderCard(hero, t) : null}
        facts={[t(`decks.formats.${open.deck.format}`), ...(hero?.health !== undefined ? [t("stat.life", { n: hero.health })] : [])]}
        groups={deckGroups(open.deck, byId, t)}
        check={check ? { valid: check.valid, problems } : null}
        onAdd={(id) => setOpen({ ...open, deck: changeCount(open.deck, id, 1) })}
        onRemove={(id) => setOpen({ ...open, deck: changeCount(open.deck, id, -1) })}
        search={<FabSearch cards={cards} hero={hero} deck={open.deck} onAdd={(id) => setOpen({ ...open, deck: changeCount(open.deck, id, 1) })} />}
        actions={
          <>
            {notice && <span role="status" className="self-center text-sm text-[#9fd8a4]">{notice}</span>}
            <button type="button" className={button} onClick={() => setOpen({ ...open, favorite: !open.favorite })} aria-pressed={open.favorite}>
              {open.favorite ? t("decks.unfavorite") : t("decks.favorite")}
            </button>
            <ExportButton deck={open.deck} engine={engineRef.current} />
            <button type="button" className={button} onClick={() => setOpen(null)}>{t("decks.close")}</button>
            <button type="button" className={primary} onClick={save}>{t("decks.save")}</button>
          </>
        }
      />
    );
  }

  return (
    <DeckLibrary
      cards={cards}
      prebuilt={prebuilt}
      saved={saved}
      engine={engineRef.current}
      onOpenSaved={(deck) => openDeck(deck.deck as CustomDeck, deck.origin, deck.id, deck.favorite)}
      onOpen={openDeck}
      onDelete={(id) => setSaved(deleteHubDeck("fab", id))}
      onToggleFavorite={(deck) => setSaved(saveHubDeck({ ...deck, favorite: !deck.favorite }, deck.updatedAt))}
    />
  );
}

function FabSearch({ cards, hero, deck, onAdd }: { cards: CardInfo[]; hero: CardInfo | undefined; deck: CustomDeck; onAdd: (id: string) => void }) {
  const { t } = useTranslation("fab");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<FabGroup | "all">("all");
  const [pitch, setPitch] = useState<0 | 1 | 2 | 3>(0);
  const [forHero, setForHero] = useState(true);
  const [playableOnly, setPlayableOnly] = useState(true);
  const identity = useMemo(() => (hero ? heroIdentity(hero) : []), [hero]);
  const counts = useMemo(() => new Map(deck.cards.map((card) => [card.id, card.count])), [deck]);
  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return cards
      .filter((card) => !isHero(card))
      .filter((card) => !playableOnly || card.playable)
      .filter((card) => !forHero || !hero || fitsHero(card, identity))
      .filter((card) => group === "all" || groupOf(card) === group)
      .filter((card) => pitch === 0 || card.pitch === pitch)
      .filter((card) => words.every((word) => `${card.name} ${card.typeText} ${card.text}`.toLowerCase().includes(word)))
      .sort((a, b) => a.name.localeCompare(b.name) || (a.pitch ?? 0) - (b.pitch ?? 0));
  }, [cards, query, group, pitch, forHero, playableOnly, hero, identity]);

  return (
    <>
      <h2 className="font-display text-lg text-[#ff8a7f]">{t("decks.search.title")}</h2>
      <label className="flex flex-col gap-1 text-sm">
        <span>{t("decks.search.query")}</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={field} placeholder={t("decks.search.placeholder")} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          <span>{t("decks.search.type")}</span>
          <select value={group} onChange={(event) => setGroup(event.target.value as FabGroup | "all")} className={field}>
            <option value="all">{t("decks.search.any")}</option>
            {FAB_GROUPS.map((key) => (
              <option key={key} value={key}>{t(`decks.groups.${key}`)}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>{t("decks.search.pitch")}</span>
          <select value={pitch} onChange={(event) => setPitch(Number(event.target.value) as 0 | 1 | 2 | 3)} className={field}>
            <option value={0}>{t("decks.search.any")}</option>
            <option value={1}>{t("decks.pitch.red")}</option>
            <option value={2}>{t("decks.pitch.yellow")}</option>
            <option value={3}>{t("decks.pitch.blue")}</option>
          </select>
        </label>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={forHero} onChange={(event) => setForHero(event.target.checked)} className="h-5 w-5 accent-[#ff8a7f]" />
        {t("decks.search.forHero", { hero: hero?.name ?? "—" })}
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={playableOnly} onChange={(event) => setPlayableOnly(event.target.checked)} className="h-5 w-5 accent-[#ff8a7f]" />
        {t("decks.search.playableOnly")}
      </label>
      <p className="text-xs text-[#c9b8ae]" role="status">
        {results.length > SEARCH_LIMIT ? t("decks.search.showing", { shown: SEARCH_LIMIT, n: results.length }) : t("decks.search.found", { n: results.length })}
      </p>
      <ul className="grid max-h-[65vh] grid-cols-3 gap-2 overflow-y-auto pr-1">
        {results.slice(0, SEARCH_LIMIT).map((card) => (
          <li key={card.id}>
            <BuilderCardTile
              card={toBuilderCard(card, t)}
              theme={FAB_THEME}
              width={96}
              count={counts.get(card.id)}
              onOpen={() => onAdd(card.id)}
              label={t("decks.search.add", { name: card.name, n: counts.get(card.id) ?? 0 })}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

function ExportButton({ deck, engine }: { deck: CustomDeck; engine: FabEngine | null }) {
  const { t } = useTranslation("fab");
  const [text, setText] = useState<string | null>(null);
  return (
    <>
      <button type="button" className={button} onClick={() => void engine?.exportText(deck).then(setText)}>{t("decks.export")}</button>
      {text !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setText(null)}>
          <div role="dialog" aria-modal="true" aria-label={t("decks.export")} onClick={(event) => event.stopPropagation()} className="flex w-full max-w-lg flex-col gap-3 rounded-xl border border-[#8c2a24] bg-[#120d0d] p-4 text-[#eee3dc]">
            <h2 className="font-display text-lg text-[#ff8a7f]">{t("decks.export")}</h2>
            <textarea readOnly value={text} rows={14} className="w-full rounded border border-[#8c2a24] bg-[#1a1414] p-2 font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
            <div className="flex justify-end gap-2">
              <button type="button" className={button} onClick={() => void navigator.clipboard?.writeText(text)}>{t("decks.copy")}</button>
              <button type="button" className={primary} onClick={() => setText(null)} autoFocus>{t("decks.done")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function DeckLibrary({
  cards,
  prebuilt,
  saved,
  engine,
  onOpenSaved,
  onOpen,
  onDelete,
  onToggleFavorite,
}: {
  cards: CardInfo[];
  prebuilt: PrebuiltDeck[];
  saved: SavedHubDeck[];
  engine: FabEngine | null;
  onOpenSaved: (deck: SavedHubDeck) => void;
  onOpen: (deck: CustomDeck, origin: SavedHubDeck["origin"]) => void;
  onDelete: (id: string) => void;
  onToggleFavorite: (deck: SavedHubDeck) => void;
}) {
  const { t } = useTranslation("fab");
  const [format, setFormat] = useState<FabFormat>("classic-constructed");
  const heroes = useMemo(
    () => cards.filter((card) => isHero(card) && card.playable && (format === "silver-age") === card.types.includes("Young")).sort((a, b) => a.name.localeCompare(b.name)),
    [cards, format],
  );
  const [heroId, setHeroId] = useState("");
  const [prebuiltId, setPrebuiltId] = useState(prebuilt[0]?.id ?? "");
  const [importText, setImportText] = useState("");
  const [importNote, setImportNote] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const runImport = async () => {
    if (!engine) return;
    const result = await engine.importText(importText, t("decks.imported"), format);
    if (!result.deck) {
      setImportNote(result.unknown.join("\n"));
      return;
    }
    if (result.unknown.length) setImportNote(t("decks.importSkipped", { n: result.unknown.length, lines: result.unknown.slice(0, 5).join(", ") }));
    onOpen(result.deck, "imported");
  };

  return (
    <div className="min-h-screen bg-[#1a1414] text-[#eee3dc]">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[#8c2a24]/50 px-4">
        <Link to="/fab" className="touch-target text-sm text-[#ff8a7f] no-underline hover:text-white">← {t("decks.backToTable")}</Link>
        <h1 className="font-display text-2xl">{t("decks.title")}</h1>
        <span className="w-12" />
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label={t("decks.yourDecks")} className="flex flex-col gap-3">
          <h2 className="font-display text-xl text-[#ff8a7f]">{t("decks.yourDecks")}</h2>
          {saved.length === 0 && <p className="text-sm text-[#c9b8ae]">{t("decks.none")}</p>}
          <ul className="grid gap-3 sm:grid-cols-2">
            {saved.map((deck) => {
              const custom = deck.deck as CustomDeck;
              const hero = cards.find((card) => card.id === custom.heroId);
              const total = custom.cards.reduce((sum, card) => sum + card.count, 0);
              return (
                <li key={deck.id} className="flex gap-3 rounded-xl border border-[#8c2a24]/60 bg-[#120d0d] p-3">
                  {hero && <BuilderCardTile card={toBuilderCard(hero, t)} theme={FAB_THEME} width={64} onOpen={() => onOpenSaved(deck)} />}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate font-display text-lg">{deck.name}</span>
                    <span className="text-xs text-[#c9b8ae]">{t(`decks.formats.${custom.format}`)} · {t("decks.cardCount", { n: total })} · {deck.legal ? t("decks.legal") : t("decks.notLegal")}{deck.origin === "random" ? ` · ${t("decks.random")}` : ""}</span>
                    <div className="mt-auto flex flex-wrap gap-2">
                      <button type="button" className={button} onClick={() => onOpenSaved(deck)}>{t("decks.edit")}</button>
                      <button type="button" className={button} aria-pressed={deck.favorite} aria-label={t(deck.favorite ? "decks.unfavoriteNamed" : "decks.favoriteNamed", { name: deck.name })} onClick={() => onToggleFavorite(deck)}>{deck.favorite ? "★" : "☆"}</button>
                      <button
                        type="button"
                        className={`min-h-11 rounded px-3 text-sm ${confirmDelete === deck.id ? "bg-red-800 text-white" : "text-[#c9b8ae] hover:text-white"}`}
                        onClick={() => (confirmDelete === deck.id ? onDelete(deck.id) : setConfirmDelete(deck.id))}
                        onBlur={() => setConfirmDelete(null)}
                      >
                        {t(confirmDelete === deck.id ? "decks.confirmDelete" : "decks.delete")}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <aside className="flex flex-col gap-5">
          <form
            className="flex flex-col gap-2 rounded-xl border border-[#8c2a24]/60 bg-[#120d0d] p-4"
            onSubmit={(event) => {
              event.preventDefault();
              const hero = heroId || heroes[0]?.id;
              if (hero) onOpen({ name: t("decks.untitled"), format, heroId: hero, cards: [] }, "built");
            }}
          >
            <h2 className="font-display text-lg text-[#ff8a7f]">{t("decks.new")}</h2>
            <label className="flex flex-col gap-1 text-sm">
              <span>{t("decks.format")}</span>
              <select value={format} onChange={(event) => { setFormat(event.target.value as FabFormat); setHeroId(""); }} className={field}>
                {FORMATS.map((key) => (
                  <option key={key} value={key}>{t(`decks.formats.${key}`)}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span>{t("decks.hero")}</span>
              <select value={heroId || heroes[0]?.id || ""} onChange={(event) => setHeroId(event.target.value)} className={field}>
                {heroes.map((hero) => (
                  <option key={hero.id} value={hero.id}>{hero.name}</option>
                ))}
              </select>
            </label>
            <button type="submit" className={primary}>{t("decks.create")}</button>
          </form>

          <div className="flex flex-col gap-2 rounded-xl border border-[#8c2a24]/60 bg-[#120d0d] p-4">
            <h2 className="font-display text-lg text-[#ff8a7f]">{t("decks.fromPrebuilt")}</h2>
            <select value={prebuiltId} onChange={(event) => setPrebuiltId(event.target.value)} className={field} aria-label={t("decks.fromPrebuilt")}>
              {prebuilt.map((deck) => (
                <option key={deck.id} value={deck.id}>{deck.name}</option>
              ))}
            </select>
            <button type="button" className={button} onClick={() => void engine?.prebuilt(prebuiltId).then((deck) => onOpen(deck, "imported"))}>{t("decks.openCopy")}</button>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-[#8c2a24]/60 bg-[#120d0d] p-4">
            <h2 className="font-display text-lg text-[#ff8a7f]">{t("decks.import")}</h2>
            <textarea value={importText} onChange={(event) => setImportText(event.target.value)} rows={6} className="w-full rounded border border-[#8c2a24] bg-[#1a1414] p-2 font-mono text-xs" placeholder={t("decks.importPlaceholder")} aria-label={t("decks.import")} />
            {importNote && <p role="alert" className="whitespace-pre-line text-xs text-amber-200">{importNote}</p>}
            <button type="button" className={button} disabled={!importText.trim()} onClick={() => void runImport()}>{t("decks.importButton")}</button>
          </div>
        </aside>
      </div>
    </div>
  );
}
