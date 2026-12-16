import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { deleteHubDeck, loadHubDecks, newHubDeckId, saveHubDeck, type SavedHubDeck } from "../../../services/hubDecks";
import { ArchidektBuilder } from "../../shared/deckbuilder/ArchidektBuilder";
import { BuilderCardTile } from "../../shared/deckbuilder/BuilderCardTile";
import { OnePieceEngine } from "../engine/OnePieceEngine";
import type { CardInfo, CustomDeck, DeckCheck, PrebuiltDeck, RandomThemes } from "../engine/types";
import { changeCount, COPY_LIMIT, deckGroups, fitsLeader, groupOf, isLeader, OP_COLORS, OP_GROUPS, toBuilderCard, type OpColor, type OpGroup } from "./opCards";
import { ONEPIECE_THEME } from "./theme";

const SEARCH_LIMIT = 90;
const field = "min-h-11 w-full rounded border border-[#f2c14e]/40 bg-[#0d1b2a] px-2 text-[#f3ead8]";
const button = "min-h-11 rounded border border-[#f2c14e]/50 px-3 text-sm hover:bg-[#f2c14e]/15";
const primary = "min-h-11 rounded bg-[#c8302c] px-4 text-sm font-semibold text-white hover:bg-[#e03a35]";

interface Open {
  id: string;
  deck: CustomDeck;
  origin: SavedHubDeck["origin"];
  favorite: boolean;
}

const colorName = (t: ReturnType<typeof useTranslation<"onepiece">>["t"], color: string) =>
  (OP_COLORS as readonly string[]).includes(color) ? t(`colors.${color as OpColor}`) : color;

/** One Piece decks: the saved list, random decks, and the Archidekt-style builder. */
export function OnePieceDecksPage() {
  const { t } = useTranslation("onepiece");
  const engineRef = useRef<OnePieceEngine | null>(null);
  const [cards, setCards] = useState<CardInfo[] | null>(null);
  const [prebuilt, setPrebuilt] = useState<PrebuiltDeck[]>([]);
  const [themes, setThemes] = useState<RandomThemes>({ colors: [], traits: [] });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedHubDeck[]>(() => loadHubDecks("onepiece"));
  const [open, setOpen] = useState<Open | null>(null);
  const [check, setCheck] = useState<DeckCheck | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const engine = new OnePieceEngine();
    engineRef.current = engine;
    Promise.all([engine.cards(), engine.decks(), engine.themes()]).then(
      ([all, decks, found]) => {
        setCards(all);
        setPrebuilt(decks);
        setThemes(found);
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
    setSaved(saveHubDeck({ id: open.id, game: "onepiece", name: open.deck.name || t("decks.untitled"), deck: open.deck, legal: check?.valid ?? false, favorite: open.favorite, origin: open.origin }));
    setNotice(t("decks.saved"));
  };

  if (error) return <p role="alert" className="m-8 rounded bg-red-900/60 p-4 text-[#f3ead8]">{t("engineError", { error })}</p>;
  if (!cards) return <p role="status" className="min-h-screen bg-[#0a1622] p-10 text-center text-[#f3ead8]">{t("loading")}</p>;

  if (open) {
    const leader = byId.get(open.deck.leaderId);
    const problems = check ? [...check.issues, ...check.unknown.map((name) => t("decks.unknownCard", { name })), ...check.unplayable.map((name) => t("decks.noRules", { name }))] : [];
    const add = (id: string) => setOpen({ ...open, deck: changeCount(open.deck, id, 1) });
    return (
      <ArchidektBuilder
        theme={ONEPIECE_THEME}
        name={open.deck.name}
        onRename={(name) => setOpen({ ...open, deck: { ...open.deck, name } })}
        face={leader ? toBuilderCard(leader, t) : null}
        facts={[
          ...(leader ? [leader.colors.map((color) => colorName(t, color)).join(" / ")] : []),
          ...(leader?.life !== undefined ? [t("stat.life", { n: leader.life })] : []),
          ...(open.origin === "random" ? [t("decks.random")] : []),
        ]}
        groups={deckGroups(open.deck, byId, t)}
        check={check ? { valid: check.valid, problems } : null}
        onAdd={add}
        onRemove={(id) => setOpen({ ...open, deck: changeCount(open.deck, id, -1) })}
        search={<OnePieceSearch cards={cards} leader={leader} deck={open.deck} onAdd={add} />}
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
      byId={byId}
      prebuilt={prebuilt}
      themes={themes}
      saved={saved}
      engine={engineRef.current}
      onOpenSaved={(deck) => openDeck(deck.deck as CustomDeck, deck.origin, deck.id, deck.favorite)}
      onOpen={openDeck}
      onDelete={(id) => setSaved(deleteHubDeck("onepiece", id))}
      onToggleFavorite={(deck) => setSaved(saveHubDeck({ ...deck, favorite: !deck.favorite }, deck.updatedAt))}
    />
  );
}

function OnePieceSearch({ cards, leader, deck, onAdd }: { cards: CardInfo[]; leader: CardInfo | undefined; deck: CustomDeck; onAdd: (id: string) => void }) {
  const { t } = useTranslation("onepiece");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<OpGroup | "all">("all");
  const [forLeader, setForLeader] = useState(true);
  const [playableOnly, setPlayableOnly] = useState(true);
  const counts = useMemo(() => new Map(deck.cards.map((card) => [card.id, card.count])), [deck]);
  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return cards
      .filter((card) => !isLeader(card) && card.cardType !== "don")
      .filter((card) => !playableOnly || card.playable)
      .filter((card) => !forLeader || fitsLeader(card, leader))
      .filter((card) => group === "all" || groupOf(card) === group)
      .filter((card) => words.every((word) => `${card.name} ${card.id} ${card.traits.join(" ")} ${card.text}`.toLowerCase().includes(word)))
      .sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || a.name.localeCompare(b.name));
  }, [cards, query, group, forLeader, playableOnly, leader]);

  return (
    <>
      <h2 className="font-display text-lg text-[#f2c14e]">{t("decks.search.title")}</h2>
      <label className="flex flex-col gap-1 text-sm">
        <span>{t("decks.search.query")}</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={field} placeholder={t("decks.search.placeholder")} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span>{t("decks.search.type")}</span>
        <select value={group} onChange={(event) => setGroup(event.target.value as OpGroup | "all")} className={field}>
          <option value="all">{t("decks.search.any")}</option>
          {OP_GROUPS.map((key) => (
            <option key={key} value={key}>{t(`decks.groups.${key}`)}</option>
          ))}
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={forLeader} onChange={(event) => setForLeader(event.target.checked)} className="h-5 w-5 accent-[#f2c14e]" />
        {t("decks.search.forLeader", { leader: leader?.name ?? "—" })}
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={playableOnly} onChange={(event) => setPlayableOnly(event.target.checked)} className="h-5 w-5 accent-[#f2c14e]" />
        {t("decks.search.playableOnly")}
      </label>
      <p className="text-xs text-[#b9c3cf]" role="status">
        {results.length > SEARCH_LIMIT ? t("decks.search.showing", { shown: SEARCH_LIMIT, n: results.length }) : t("decks.search.found", { n: results.length })}
      </p>
      <ul className="grid max-h-[65vh] grid-cols-3 gap-2 overflow-y-auto pr-1">
        {results.slice(0, SEARCH_LIMIT).map((card) => {
          const count = counts.get(card.id) ?? 0;
          return (
            <li key={card.id}>
              <BuilderCardTile
                card={toBuilderCard(card, t)}
                theme={ONEPIECE_THEME}
                width={96}
                count={count || undefined}
                onOpen={() => count < COPY_LIMIT && onAdd(card.id)}
                label={t("decks.search.add", { name: card.name, n: count })}
              />
            </li>
          );
        })}
      </ul>
    </>
  );
}

function ExportButton({ deck, engine }: { deck: CustomDeck; engine: OnePieceEngine | null }) {
  const { t } = useTranslation("onepiece");
  const [text, setText] = useState<string | null>(null);
  return (
    <>
      <button type="button" className={button} onClick={() => void engine?.exportText(deck).then(setText)}>{t("decks.export")}</button>
      {text !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setText(null)}>
          <div role="dialog" aria-modal="true" aria-label={t("decks.export")} onClick={(event) => event.stopPropagation()} className="flex w-full max-w-lg flex-col gap-3 rounded-xl border border-[#f2c14e]/50 bg-[#0d1b2a] p-4 text-[#f3ead8]">
            <h2 className="font-display text-lg text-[#f2c14e]">{t("decks.export")}</h2>
            <textarea readOnly value={text} rows={14} className="w-full rounded border border-[#f2c14e]/40 bg-[#0a1622] p-2 font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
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
  byId,
  prebuilt,
  themes,
  saved,
  engine,
  onOpenSaved,
  onOpen,
  onDelete,
  onToggleFavorite,
}: {
  cards: CardInfo[];
  byId: ReadonlyMap<string, CardInfo>;
  prebuilt: PrebuiltDeck[];
  themes: RandomThemes;
  saved: SavedHubDeck[];
  engine: OnePieceEngine | null;
  onOpenSaved: (deck: SavedHubDeck) => void;
  onOpen: (deck: CustomDeck, origin: SavedHubDeck["origin"]) => void;
  onDelete: (id: string) => void;
  onToggleFavorite: (deck: SavedHubDeck) => void;
}) {
  const { t } = useTranslation("onepiece");
  const leaders = useMemo(() => cards.filter((card) => isLeader(card) && card.playable).sort((a, b) => a.colors.join().localeCompare(b.colors.join()) || a.name.localeCompare(b.name)), [cards]);
  const leaderGroups = useMemo(() => {
    const groups = new Map<string, CardInfo[]>();
    for (const leader of leaders) {
      const key = leader.colors.map((color) => colorName(t, color)).join(" / ");
      groups.set(key, [...(groups.get(key) ?? []), leader]);
    }
    return [...groups];
  }, [leaders, t]);
  const [leaderId, setLeaderId] = useState("");
  const [prebuiltId, setPrebuiltId] = useState(prebuilt[0]?.id ?? "");
  const [importText, setImportText] = useState("");
  const [importNote, setImportNote] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [randomColor, setRandomColor] = useState("");
  const [randomTrait, setRandomTrait] = useState("");
  const [rolling, setRolling] = useState(false);
  const [randomNote, setRandomNote] = useState<string | null>(null);

  const runImport = async () => {
    if (!engine) return;
    const result = await engine.importText(importText, t("decks.imported"));
    if (!result.deck) {
      setImportNote(result.unknown.join("\n"));
      return;
    }
    if (result.unknown.length) setImportNote(t("decks.importSkipped", { n: result.unknown.length, lines: result.unknown.slice(0, 5).join(", ") }));
    onOpen(result.deck, "imported");
  };

  const roll = async () => {
    if (!engine) return;
    setRolling(true);
    setRandomNote(null);
    try {
      const { deck } = await engine.random({ seed: crypto.randomUUID(), ...(randomColor ? { color: randomColor } : {}), ...(randomTrait ? { trait: randomTrait } : {}) });
      onOpen({ ...deck, name: t("decks.randomName", { leader: byId.get(deck.leaderId)?.name ?? deck.leaderId }) }, "random");
    } catch (reason) {
      setRandomNote(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRolling(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a1622] text-[#f3ead8]">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[#f2c14e]/30 px-4">
        <Link to="/onepiece" className="touch-target text-sm text-[#f2c14e] no-underline hover:text-white">← {t("decks.backToTable")}</Link>
        <h1 className="font-display text-2xl">{t("decks.title")}</h1>
        <span className="w-12" />
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label={t("decks.yourDecks")} className="flex flex-col gap-3">
          <h2 className="font-display text-xl text-[#f2c14e]">{t("decks.yourDecks")}</h2>
          {saved.length === 0 && <p className="text-sm text-[#b9c3cf]">{t("decks.none")}</p>}
          <ul className="grid gap-3 sm:grid-cols-2">
            {saved.map((deck) => {
              const custom = deck.deck as CustomDeck;
              const leader = byId.get(custom.leaderId);
              const total = custom.cards.reduce((sum, card) => sum + card.count, 0);
              return (
                <li key={deck.id} className="flex gap-3 rounded-xl border border-[#f2c14e]/30 bg-[#0d1b2a] p-3">
                  {leader && <BuilderCardTile card={toBuilderCard(leader, t)} theme={ONEPIECE_THEME} width={64} onOpen={() => onOpenSaved(deck)} />}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate font-display text-lg">{deck.name}</span>
                    <span className="text-xs text-[#b9c3cf]">
                      {t("decks.cardCount", { n: total })} · {deck.legal ? t("decks.legal") : t("decks.notLegal")}
                      {deck.origin === "random" ? ` · ${t("decks.random")}` : ""}
                    </span>
                    <div className="mt-auto flex flex-wrap gap-2">
                      <button type="button" className={button} onClick={() => onOpenSaved(deck)}>{t("decks.edit")}</button>
                      <button type="button" className={button} aria-pressed={deck.favorite} aria-label={t(deck.favorite ? "decks.unfavoriteNamed" : "decks.favoriteNamed", { name: deck.name })} onClick={() => onToggleFavorite(deck)}>{deck.favorite ? "★" : "☆"}</button>
                      <button
                        type="button"
                        className={`min-h-11 rounded px-3 text-sm ${confirmDelete === deck.id ? "bg-red-800 text-white" : "text-[#b9c3cf] hover:text-white"}`}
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
          <div className="flex flex-col gap-2 rounded-xl border border-[#f2c14e]/60 bg-[#0d1b2a] p-4">
            <h2 className="font-display text-lg text-[#f2c14e]">{t("decks.randomTitle")}</h2>
            <p className="text-xs text-[#b9c3cf]">{t("decks.randomHelp")}</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-sm">
                <span>{t("decks.randomColor")}</span>
                <select value={randomColor} onChange={(event) => setRandomColor(event.target.value)} className={field}>
                  <option value="">{t("decks.search.any")}</option>
                  {themes.colors.map((color) => (
                    <option key={color} value={color}>{colorName(t, color)}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span>{t("decks.randomTrait")}</span>
                <select value={randomTrait} onChange={(event) => setRandomTrait(event.target.value)} className={field}>
                  <option value="">{t("decks.search.any")}</option>
                  {themes.traits.map((trait) => (
                    <option key={trait} value={trait}>{trait}</option>
                  ))}
                </select>
              </label>
            </div>
            {randomNote && <p role="alert" className="text-xs text-amber-200">{randomNote}</p>}
            <button type="button" className={primary} disabled={rolling} onClick={() => void roll()}>{t(rolling ? "decks.rolling" : "decks.roll")}</button>
          </div>

          <form
            className="flex flex-col gap-2 rounded-xl border border-[#f2c14e]/30 bg-[#0d1b2a] p-4"
            onSubmit={(event) => {
              event.preventDefault();
              const leader = leaderId || leaders[0]?.id;
              if (leader) onOpen({ name: t("decks.untitled"), leaderId: leader, cards: [] }, "built");
            }}
          >
            <h2 className="font-display text-lg text-[#f2c14e]">{t("decks.new")}</h2>
            <label className="flex flex-col gap-1 text-sm">
              <span>{t("decks.leader")}</span>
              <select value={leaderId || leaders[0]?.id || ""} onChange={(event) => setLeaderId(event.target.value)} className={field}>
                {leaderGroups.map(([colors, group]) => (
                  <optgroup key={colors} label={colors}>
                    {group.map((leader) => (
                      <option key={leader.id} value={leader.id}>{leader.name} ({leader.id})</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <button type="submit" className={button}>{t("decks.create")}</button>
          </form>

          <div className="flex flex-col gap-2 rounded-xl border border-[#f2c14e]/30 bg-[#0d1b2a] p-4">
            <h2 className="font-display text-lg text-[#f2c14e]">{t("decks.fromPrebuilt")}</h2>
            <select value={prebuiltId} onChange={(event) => setPrebuiltId(event.target.value)} className={field} aria-label={t("decks.fromPrebuilt")}>
              {prebuilt.map((deck) => (
                <option key={deck.id} value={deck.id}>{deck.name}</option>
              ))}
            </select>
            <button type="button" className={button} onClick={() => void engine?.prebuilt(prebuiltId).then((deck) => onOpen(deck, "imported"))}>{t("decks.openCopy")}</button>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-[#f2c14e]/30 bg-[#0d1b2a] p-4">
            <h2 className="font-display text-lg text-[#f2c14e]">{t("decks.import")}</h2>
            <textarea value={importText} onChange={(event) => setImportText(event.target.value)} rows={6} className="w-full rounded border border-[#f2c14e]/40 bg-[#0a1622] p-2 font-mono text-xs" placeholder={t("decks.importPlaceholder")} aria-label={t("decks.import")} />
            {importNote && <p role="alert" className="whitespace-pre-line text-xs text-amber-200">{importNote}</p>}
            <button type="button" className={button} disabled={!importText.trim()} onClick={() => void runImport()}>{t("decks.importButton")}</button>
          </div>
        </aside>
      </div>
    </div>
  );
}
