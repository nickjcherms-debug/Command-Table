import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { BuilderCardTile } from "./BuilderCardTile";
import type { BuilderCard, BuilderCheck, BuilderTheme, DeckGroup, DeckRow } from "./types";

/** The strip of each card left showing in an overlapping stack column. */
const STACK_PEEK = 30;
const CARD_WIDTH = 140;
const CARD_HEIGHT = Math.round((CARD_WIDTH * 7) / 5);

export interface ArchidektBuilderProps {
  theme: BuilderTheme;
  /** The deck's name, editable in the banner. */
  name: string;
  onRename: (name: string) => void;
  /** The deck's face card (hero, leader, commander) for the banner art. */
  face: BuilderCard | null;
  /** Short banner facts, e.g. ["Classic Constructed", "60 cards"]. */
  facts: string[];
  groups: DeckGroup[];
  check: BuilderCheck | null;
  /** The search column: the game's own search box, filters and results. */
  search: ReactNode;
  /** Buttons for the toolbar (save, import, export, play, random…). */
  actions: ReactNode;
  onAdd: (cardId: string) => void;
  onRemove: (cardId: string) => void;
  /** Extra lines for the details window, e.g. "Legal in Blitz". */
  detailsExtra?: (card: BuilderCard) => ReactNode;
}

/**
 * The Archidekt-style deck builder the hub games share: a banner with the
 * deck's face card, the deck as overlapping card stacks (one column per
 * category) or as a list, a search column, and a card details window with the
 * count controls. Display only: the game decides every rule.
 */
export function ArchidektBuilder(props: ArchidektBuilderProps) {
  const { theme, groups, check, onAdd, onRemove } = props;
  const { t } = useTranslation("builder");
  const [view, setView] = useState<"stacks" | "list">("stacks");
  const [details, setDetails] = useState<string | null>(null);
  const rows = groups.flatMap((group) => group.rows);
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const detailsRow = details ? rows.find((row) => row.card.id === details) : undefined;

  return (
    <div className="min-h-screen" style={{ background: theme.bg, color: theme.text }}>
      <DeckBanner {...props} total={total} />

      <div className="mx-auto flex max-w-[1600px] flex-wrap gap-4 px-3 py-4 sm:px-5">
        <aside aria-label={t("search.title")} className="order-2 flex min-w-0 flex-[1_1_300px] flex-col gap-3 rounded-xl border p-3 lg:order-1 lg:max-w-[360px]" style={{ background: theme.panel, borderColor: theme.border }}>
          {props.search}
        </aside>

        <main className="order-1 flex min-w-0 flex-[999_1_560px] flex-col gap-3 lg:order-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label={t("view.label")} className="flex overflow-hidden rounded border" style={{ borderColor: theme.border }}>
              {(["stacks", "list"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={view === mode}
                  onClick={() => setView(mode)}
                  className="min-h-11 px-4 text-sm"
                  style={view === mode ? { background: theme.accent, color: theme.onAccent } : { color: theme.text }}
                >
                  {t(`view.${mode}`)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">{props.actions}</div>
          </div>

          {check && (
            <section
              aria-label={t("check.title")}
              role="status"
              className="rounded-lg border px-3 py-2 text-sm"
              style={{ borderColor: check.valid ? "#4d8a5b" : "#a8332b", background: check.valid ? "rgba(77,138,91,0.15)" : "rgba(168,51,43,0.18)" }}
            >
              <strong>{check.valid ? t("check.ok") : t("check.problems", { n: check.problems.length })}</strong>
              {!check.valid && (
                <ul className="mt-1 list-disc pl-5">
                  {check.problems.slice(0, 8).map((problem, i) => (
                    <li key={i}>{problem}</li>
                  ))}
                  {check.problems.length > 8 && <li>{t("check.more", { n: check.problems.length - 8 })}</li>}
                </ul>
              )}
            </section>
          )}

          {rows.length === 0 ? (
            <p className="rounded-xl border p-6 text-center text-sm" style={{ borderColor: theme.border, color: theme.muted }}>{t("empty")}</p>
          ) : view === "stacks" ? (
            <div className="flex gap-4 overflow-x-auto pb-3">
              {groups.filter((group) => group.rows.length > 0).map((group) => (
                <section key={group.key} aria-label={group.title} className="shrink-0" style={{ width: CARD_WIDTH }}>
                  <h3 className={`mb-2 flex items-baseline justify-between text-sm ${theme.headingFont}`} style={{ color: theme.accent }}>
                    <span>{group.title}</span>
                    <span className="tabular-nums" style={{ color: theme.muted }}>{group.rows.reduce((sum, row) => sum + row.count, 0)}</span>
                  </h3>
                  <ol className="flex flex-col">
                    {group.rows.map((row, i) => (
                      <li
                        key={row.card.id}
                        className="transition-[margin] duration-150 [&:focus-within+li]:!mt-[-12px] [&:hover+li]:!mt-[-12px]"
                        style={{ marginTop: i === 0 ? 0 : -(CARD_HEIGHT - STACK_PEEK) }}
                      >
                        <BuilderCardTile card={row.card} theme={theme} width={CARD_WIDTH} count={row.count} onOpen={() => setDetails(row.card.id)} />
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
              {groups.filter((group) => group.rows.length > 0).map((group) => (
                <section key={group.key} aria-label={group.title} className="rounded-xl border p-3" style={{ borderColor: theme.border, background: theme.panel }}>
                  <h3 className={`mb-1 flex justify-between text-sm ${theme.headingFont}`} style={{ color: theme.accent }}>
                    <span>{group.title}</span>
                    <span className="tabular-nums" style={{ color: theme.muted }}>{group.rows.reduce((sum, row) => sum + row.count, 0)}</span>
                  </h3>
                  <ul className="flex flex-col">
                    {group.rows.map((row) => (
                      <ListRow key={row.card.id} row={row} theme={theme} onOpen={() => setDetails(row.card.id)} onAdd={onAdd} onRemove={onRemove} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </main>
      </div>

      {detailsRow && (
        <CardDetails row={detailsRow} theme={theme} onClose={() => setDetails(null)} onAdd={onAdd} onRemove={onRemove} extra={props.detailsExtra?.(detailsRow.card)} />
      )}
    </div>
  );
}

/** Landscape tablets and short laptop screens: the banner gives the deck its height back. */
const SHORT_SCREEN = "(max-height: 860px)";

function useShortScreen(): boolean {
  const [short, setShort] = useState(() => typeof window !== "undefined" && window.matchMedia?.(SHORT_SCREEN).matches === true);
  useEffect(() => {
    const query = window.matchMedia?.(SHORT_SCREEN);
    if (!query) return;
    const update = () => setShort(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return short;
}

function DeckBanner({ theme, name, onRename, face, facts, total }: ArchidektBuilderProps & { total: number }) {
  const { t } = useTranslation("builder");
  const short = useShortScreen();
  return (
    <header className="relative overflow-hidden border-b" style={{ borderColor: theme.border, background: theme.panel }}>
      {face?.image && (
        <img src={face.image} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 blur-sm" />
      )}
      <div className={`relative mx-auto flex max-w-[1600px] flex-wrap items-end gap-4 px-3 sm:px-5 ${short ? "py-2" : "py-5"}`}>
        {face && <BuilderCardTile card={face} theme={theme} width={short ? 56 : 96} label={t("banner.face", { name: face.name })} />}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label className="flex flex-col">
            <span className="text-[10px] uppercase tracking-widest" style={{ color: theme.muted }}>{t("banner.name")}</span>
            <input
              value={name}
              onChange={(event) => onRename(event.target.value)}
              className={`w-full max-w-xl border-b bg-transparent font-semibold outline-none ${short ? "text-xl" : "text-2xl sm:text-3xl"} ${theme.headingFont}`}
              style={{ borderColor: theme.border, color: theme.text }}
            />
          </label>
          <p className="flex flex-wrap gap-x-3 text-sm" style={{ color: theme.muted }}>
            {face && <span>{face.name}</span>}
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
            <span>{t("banner.cards", { n: total })}</span>
          </p>
        </div>
      </div>
    </header>
  );
}

function ListRow({ row, theme, onOpen, onAdd, onRemove }: { row: DeckRow; theme: BuilderTheme; onOpen: () => void; onAdd: (id: string) => void; onRemove: (id: string) => void }) {
  const { t } = useTranslation("builder");
  return (
    <li className="flex min-h-11 items-center gap-2 border-b py-1 last:border-b-0" style={{ borderColor: theme.border }}>
      <span className="w-6 text-right tabular-nums">{row.count}</span>
      {row.card.mark && <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: row.card.mark.color }} />}
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 truncate text-left text-sm hover:underline">
        {row.card.name}
      </button>
      <button type="button" aria-label={t("count.remove", { name: row.card.name })} onClick={() => onRemove(row.card.id)} className="h-9 w-9 rounded border" style={{ borderColor: theme.border }}>−</button>
      <button type="button" aria-label={t("count.add", { name: row.card.name })} disabled={!row.canAdd} onClick={() => onAdd(row.card.id)} className="h-9 w-9 rounded border disabled:opacity-30" style={{ borderColor: theme.border }}>+</button>
    </li>
  );
}

function CardDetails({ row, theme, onClose, onAdd, onRemove, extra }: { row: DeckRow; theme: BuilderTheme; onClose: () => void; onAdd: (id: string) => void; onRemove: (id: string) => void; extra?: ReactNode }) {
  const { t } = useTranslation("builder");
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const { card } = row;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={card.name}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-3xl flex-wrap gap-5 overflow-y-auto rounded-xl border p-5"
        style={{ background: theme.panel, borderColor: theme.border, color: theme.text }}
      >
        <BuilderCardTile card={card} theme={theme} width={240} />
        <div className="flex min-w-0 flex-1 basis-[260px] flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <h2 className={`text-2xl font-semibold ${theme.headingFont}`} style={{ color: theme.accent }}>{card.name}</h2>
            <button ref={closeRef} type="button" onClick={onClose} className="min-h-11 px-2 text-sm" style={{ color: theme.muted }}>{t("details.close")}</button>
          </div>
          <p className="text-sm" style={{ color: theme.muted }}>{card.typeText}</p>
          {card.stats && <p className="text-sm">{card.stats}</p>}
          {card.text && <p className="whitespace-pre-line text-sm leading-relaxed">{card.text}</p>}
          {extra}
          {!card.playable && <p className="text-sm text-amber-200">{t("details.noRules")}</p>}
          <div className="mt-auto flex items-center gap-3 pt-3">
            <button type="button" onClick={() => onRemove(card.id)} disabled={row.count === 0} className="min-h-11 min-w-11 rounded border text-lg disabled:opacity-30" style={{ borderColor: theme.border }} aria-label={t("count.remove", { name: card.name })}>−</button>
            <span className="min-w-16 text-center tabular-nums" aria-live="polite">{t("details.inDeck", { n: row.count })}</span>
            <button type="button" onClick={() => onAdd(card.id)} disabled={!row.canAdd} className="min-h-11 min-w-11 rounded text-lg disabled:opacity-30" style={{ background: theme.accent, color: theme.onAccent }} aria-label={t("count.add", { name: card.name })}>+</button>
          </div>
        </div>
      </div>
    </div>
  );
}
