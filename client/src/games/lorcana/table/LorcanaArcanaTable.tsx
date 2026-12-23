import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ActionView, CardView, PlayerView, Seat } from "../engine/types";
import { actionLabel } from "./actionLabel";
import type { LorcanaTableProps } from "./LorcanaTable";
import { Row } from "./tableParts";
import { OpeningHand } from "./OpeningHand";
import { cardName, NONE, PENDING_FAMILIES } from "./tableShared";

/**
 * The Arcana layout ("Inkwell Dock"): each player's lore as a crest in the left
 * margin, the board in the middle, the picked card's page on the right, and a
 * dock along the bottom holding the inkwell and the hand. Display only: every
 * number and every action comes from the engine's view.
 */
export function LorcanaArcanaTable({
  view,
  names,
  cards,
  rejection,
  onAct,
  onAlterHand,
  onPass,
  onConcede,
  onToggleLayout,
}: LorcanaTableProps & { onToggleLayout: () => void }) {
  const { t } = useTranslation("lorcana");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmingConcede, setConfirmingConcede] = useState(false);
  const me = view.seat;
  const other: Seat = me === "player_one" ? "player_two" : "player_one";
  const you = view.players[me];
  const them = view.players[other];

  const byId = useMemo(() => {
    const map = new Map<string, CardView>();
    for (const player of Object.values(view.players)) {
      for (const card of [...player.hand, ...player.play, ...player.inkwell, ...player.discard]) map.set(card.id, card);
    }
    return map;
  }, [view]);
  const nameOf = (cardId: string | undefined) => {
    if (!cardId) return t("card.unknown");
    const definitionId = byId.get(cardId)?.definitionId;
    return definitionId ? cardName(cards[definitionId], definitionId) : t("card.hidden");
  };

  const actions = view.actions ?? [];
  const actionableIds = new Set(actions.map((action) => action.cardId).filter((id): id is string => Boolean(id)));
  const loose = actions.filter((action) => PENDING_FAMILIES.has(action.family));
  const forSelected = selectedId ? actions.filter((action) => action.cardId === selectedId) : [];
  const inkForSelected = forSelected.find((action) => action.family === "putCardIntoInkwell");
  const anyInk = actions.some((action) => action.family === "putCardIntoInkwell");
  const pageActions = [...forSelected, ...loose.filter((action) => !forSelected.includes(action))].filter((action) => action !== inkForSelected);
  const mulligan = actions.some((action) => action.family === "alterHand");
  const selectedCard = selectedId ? byId.get(selectedId) : undefined;
  const selectedInfo = selectedCard?.definitionId ? cards[selectedCard.definitionId] : undefined;

  const select = (id: string) => setSelectedId((current) => (current === id ? null : id));
  const run = (action: ActionView) => {
    setSelectedId(null);
    onAct(action.index);
  };

  const status = view.winner
    ? t(view.winner === me ? "status.won" : "status.lost")
    : view.actor === me
      ? t("status.yourDecision")
      : t("status.waiting", { name: view.actor ? names[view.actor] : names[other] });

  return (
    <div data-testid="lorcana-arcana" className="mx-auto flex max-w-[1500px] flex-col gap-3 px-2 py-3 sm:px-4">
      <div className="grid gap-3 lg:grid-cols-[200px_minmax(0,1fr)_260px]">
        {/* the margin: both lore crests, the turn between them */}
        <aside className="flex items-center justify-between gap-3 rounded-xl border border-[#e8c46a]/25 bg-[#070d24]/70 p-3 lg:flex-col lg:justify-between lg:py-5">
          <LoreCrest player={them} name={names[other]} mine={false} active={view.turnSeat === other} deciding={view.actor === other} />
          <div className="flex flex-col items-center gap-1 text-center">
            <span className="text-xs text-[#f4ecd6]/70">{t("status.turn", { turn: view.turn, name: view.turnSeat ? names[view.turnSeat] : "—" })}</span>
            <strong role="status" className="font-['Cormorant_Garamond'] text-xl italic text-[#f3d993]">{status}</strong>
          </div>
          <LoreCrest player={you} name={names[me]} mine active={view.turnSeat === me} deciding={view.actor === me} />
        </aside>

        {/* the board */}
        <div className="flex min-w-0 flex-col gap-2">
          <Row label={t("zone.theirPlay")} cards={them.play} cardsInfo={cards} actionableIds={NONE} selectedId={selectedId} onSelect={select} />
          <div aria-hidden="true" className="h-px bg-[linear-gradient(90deg,transparent,rgba(232,196,106,0.45),transparent)]" />
          <Row label={t("zone.yourPlay")} cards={you.play} cardsInfo={cards} actionableIds={actionableIds} selectedId={selectedId} onSelect={select} />
          {rejection && <p role="alert" className="rounded bg-red-900/60 px-3 py-2 text-sm">{t("status.rejected", { reason: rejection })}</p>}
          <details className="text-sm text-[#f4ecd6]/80">
            <summary className="cursor-pointer py-2">{t("zone.discards")}</summary>
            <Row label={t("zone.yourDiscard")} cards={you.discard} cardsInfo={cards} actionableIds={NONE} selectedId={selectedId} onSelect={select} size="sm" />
            <Row label={t("zone.theirDiscard")} cards={them.discard} cardsInfo={cards} actionableIds={NONE} selectedId={selectedId} onSelect={select} size="sm" />
          </details>
        </div>

        {/* the picked card's page */}
        <article className="flex flex-col gap-2 rounded-xl border border-[#e8c46a]/45 bg-[#0d173a]/95 p-3">
          {selectedInfo ? (
            <>
              {selectedInfo.imageUrl && <img src={selectedInfo.imageUrl} alt="" className="mx-auto hidden w-40 rounded-lg lg:block" />}
              <h2 className="font-['Cormorant_Garamond'] text-xl font-semibold italic text-[#f3d993]">{cardName(selectedInfo, "")}</h2>
              <p className="text-xs text-[#f4ecd6]/80">
                {t("card.summary", { cost: selectedInfo.cost, type: selectedInfo.cardType, ink: selectedInfo.inkType.join("/") })}
                {selectedCard?.strength !== undefined && ` · ${t("card.stats", { strength: selectedCard.strength, willpower: selectedCard.willpower ?? 0, lore: selectedCard.lore ?? 0 })}`}
              </p>
              {selectedInfo.text && <p className="whitespace-pre-line text-sm">{selectedInfo.text}</p>}
            </>
          ) : (
            <p className="text-sm text-[#f4ecd6]/70">{t("action.pickCard")}</p>
          )}
          {pageActions.length > 0 && (
            <ul className="mt-auto flex flex-col gap-1.5 pt-2">
              {pageActions.map((action, i) => (
                <li key={action.index}>
                  <button
                    type="button"
                    onClick={() => run(action)}
                    className={`min-h-11 w-full rounded-lg px-3 py-1.5 text-left text-sm ${
                      i === 0 ? "bg-[#e8c46a] font-semibold text-[#0d173a] hover:bg-[#f3d993]" : "border border-[#e8c46a]/50 text-[#f3d993] hover:bg-[#e8c46a]/15"
                    }`}
                  >
                    {actionLabel(t, action, me, nameOf)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>

      {/* the dock: inkwell, hand, turn controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#e8c46a]/35 bg-[linear-gradient(180deg,rgba(17,27,69,0.92),rgba(7,13,36,0.98))] p-3 lg:flex-row lg:items-center">
        <section aria-label={t("hud.inkLabel", { available: you.inkAvailable, total: you.inkTotal })} className="flex flex-col gap-2 lg:w-[270px] lg:shrink-0">
          <div className="flex items-baseline justify-between">
            <span className="font-['Cormorant_Garamond'] text-lg font-semibold text-[#f3d993]">{t("dock.inkwell")}</span>
            <span className="text-xs text-[#f4ecd6]/80">{t("dock.inkReady", { available: you.inkAvailable, total: you.inkTotal })}</span>
          </div>
          <div aria-hidden="true" className="flex flex-wrap gap-1.5">
            {Array.from({ length: you.inkTotal }, (_, i) => (
              <span
                key={i}
                className={`h-8 w-6 rounded-[50%_50%_50%_50%/60%_60%_40%_40%] ${
                  i < you.inkAvailable ? "bg-[radial-gradient(circle_at_40%_35%,#f6dd9a,#c89a32)] shadow-[0_0_8px_rgba(232,196,106,0.5)]" : "border-[1.5px] border-[#e8c46a]/45"
                }`}
              />
            ))}
          </div>
          {inkForSelected ? (
            <button
              type="button"
              onClick={() => run(inkForSelected)}
              className="min-h-11 rounded-lg border border-dashed border-[#e8c46a] bg-[#e8c46a]/15 px-3 text-sm font-semibold text-[#f3d993] hover:bg-[#e8c46a]/25"
            >
              {actionLabel(t, inkForSelected, me, nameOf)}
            </button>
          ) : (
            <p className="flex min-h-11 items-center justify-center rounded-lg border border-dashed border-[#e8c46a]/40 px-3 text-center text-xs text-[#f4ecd6]/75">
              {anyInk ? t("dock.inkPick") : t("dock.inkNone")}
            </p>
          )}
        </section>
        <div className="min-w-0 flex-1">
          {mulligan ? (
            <OpeningHand key={me} cards={you.hand} cardsInfo={cards} onInspect={setSelectedId} onConfirm={onAlterHand} />
          ) : (
            <Row label={t("zone.yourHand")} cards={you.hand} cardsInfo={cards} actionableIds={actionableIds} selectedId={selectedId} onSelect={select} />
          )}
        </div>
        <div className="flex flex-wrap gap-2 lg:w-[160px] lg:flex-col">
          {view.canPassTurn && !view.winner && (
            <button type="button" onClick={onPass} className="min-h-12 flex-1 rounded-lg border border-[#e8c46a] bg-[#e8c46a]/15 px-4 font-semibold text-[#f3d993] hover:bg-[#e8c46a]/25">
              {t("action.endTurn")}
            </button>
          )}
          {!view.winner && (
            <button
              type="button"
              onClick={() => (confirmingConcede ? onConcede() : setConfirmingConcede(true))}
              onBlur={() => setConfirmingConcede(false)}
              className={`min-h-11 rounded-lg px-3 text-sm ${confirmingConcede ? "bg-red-800 text-white" : "text-[#f4ecd6]/70 hover:text-white"}`}
            >
              {t(confirmingConcede ? "action.confirmConcede" : "action.concede")}
            </button>
          )}
          <button type="button" onClick={onToggleLayout} className="min-h-11 rounded-lg px-3 text-sm text-[#f4ecd6]/70 hover:text-white">
            {t("layout.classic")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** A player's lore as a ring filling toward the goal, with their name and counts. */
function LoreCrest({ player, name, mine, active, deciding }: { player: PlayerView; name: string; mine: boolean; active: boolean; deciding: boolean }) {
  const { t } = useTranslation("lorcana");
  const share = player.loreToWin > 0 ? Math.min(player.lore / player.loreToWin, 1) : 0;
  const ring = mine ? "#e8c46a" : "#bfc6eb";
  const nameEl = (
    <span className={`font-['Cormorant_Garamond'] text-xl font-semibold italic ${mine ? "text-[#f3d993]" : "text-[#d9dcef]"}`}>
      {name}
      {deciding && <span className="ml-2 align-middle text-xs not-italic text-[#f4ecd6]/80">{t("hud.deciding")}</span>}
    </span>
  );
  return (
    <section
      data-testid={`hud-${player.seat}`}
      aria-label={`${name}: ${t("hud.loreLabel", { lore: player.lore, goal: player.loreToWin })}`}
      className="flex flex-col items-center gap-1.5"
    >
      <div
        className={`grid h-24 w-24 place-items-center rounded-full lg:h-32 lg:w-32 ${active ? "shadow-[0_0_28px_rgba(232,196,106,0.3)]" : ""}`}
        style={{ background: `conic-gradient(${ring} 0 ${share * 100}%, rgba(255,255,255,0.08) ${share * 100}% 100%)` }}
      >
        <div className="flex h-[82px] w-[82px] flex-col items-center justify-center rounded-full bg-[#111b45] lg:h-[110px] lg:w-[110px]">
          <span className={`font-['Cormorant_Garamond'] text-4xl font-bold leading-none tabular-nums lg:text-5xl ${mine ? "text-[#f3d993]" : "text-[#e6e9f7]"}`}>{player.lore}</span>
          <span className="text-[9px] uppercase tracking-widest text-[#f4ecd6]/70">{t("dock.loreOf", { goal: player.loreToWin })}</span>
        </div>
      </div>
      {nameEl}
      <span className="text-xs text-[#f4ecd6]/75">
        {mine
          ? `${t("hud.deck", { n: player.deckCount })} · ${t("hud.discard", { n: player.discard.length })}`
          : `◆ ${t("hud.ink", { available: player.inkAvailable, total: player.inkTotal })} · ${t("hud.hand", { n: player.handCount })} · ${t("hud.deck", { n: player.deckCount })}`}
      </span>
    </section>
  );
}
