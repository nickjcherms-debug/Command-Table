import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ActionView, CardInfo, CardView, PlayerView, Seat, SeatView } from "../engine/types";
import { actionLabel } from "./actionLabel";
import { CardFace } from "./CardFace";

const NONE: ReadonlySet<string> = new Set();
const PENDING_FAMILIES = new Set<ActionView["family"]>(["chooseWhoGoesFirst", "alterHand", "resolveBag", "resolveEffect"]);

function cardName(info: CardInfo | undefined, fallback: string): string {
  if (!info) return fallback;
  return info.version ? `${info.name} – ${info.version}` : info.name;
}

function PlayerHud({ player, name, active, deciding }: { player: PlayerView; name: string; active: boolean; deciding: boolean }) {
  const { t } = useTranslation("lorcana");
  const filled = Math.min(player.lore, player.loreToWin);
  return (
    <div
      data-testid={`hud-${player.seat}`}
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-2 ${active ? "border-[#e8c46a]" : "border-[#e8c46a]/25"} bg-[#0d173a]/90`}
    >
      <span className="font-['Cormorant_Garamond'] text-lg font-semibold italic text-[#f3d993]">
        {name}
        {deciding && <span className="ml-2 align-middle text-xs not-italic text-[#f4ecd6]/80">{t("hud.deciding")}</span>}
      </span>
      <span className="flex items-center gap-2" aria-label={t("hud.loreLabel", { lore: player.lore, goal: player.loreToWin })}>
        <span className="text-2xl font-bold tabular-nums text-[#f3d993]">{player.lore}</span>
        <span aria-hidden="true" className="hidden gap-0.5 sm:flex">
          {Array.from({ length: player.loreToWin }, (_, i) => (
            <span key={i} className={`h-3 w-2 rotate-45 ${i < filled ? "bg-[#e8c46a]" : "bg-[#e8c46a]/15"}`} />
          ))}
        </span>
      </span>
      <span className="text-sm" aria-label={t("hud.inkLabel", { available: player.inkAvailable, total: player.inkTotal })}>
        <span aria-hidden="true">◆ </span>
        {t("hud.ink", { available: player.inkAvailable, total: player.inkTotal })}
      </span>
      <span className="text-sm text-[#f4ecd6]/80">{t("hud.hand", { n: player.handCount })}</span>
      <span className="text-sm text-[#f4ecd6]/80">{t("hud.deck", { n: player.deckCount })}</span>
      <span className="text-sm text-[#f4ecd6]/80">{t("hud.discard", { n: player.discard.length })}</span>
    </div>
  );
}

function Row({ cards, cardsInfo, actionableIds, selectedId, onSelect, label, size }: {
  cards: CardView[];
  cardsInfo: Record<string, CardInfo>;
  actionableIds: ReadonlySet<string>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <section aria-label={label} className="flex min-h-[132px] items-center gap-2 overflow-x-auto px-1 py-2">
      {cards.length === 0 && <span className="text-xs text-[#f4ecd6]/40">{label}</span>}
      {cards.map((card) => (
        <CardFace
          key={card.id}
          card={card}
          info={card.definitionId ? cardsInfo[card.definitionId] : undefined}
          actionable={actionableIds.has(card.id)}
          selected={selectedId === card.id}
          onSelect={() => onSelect(card.id)}
          size={size}
        />
      ))}
    </section>
  );
}

export function LorcanaTable({
  view,
  names,
  cards,
  rejection,
  onAct,
  onPass,
  onConcede,
}: {
  view: SeatView;
  names: Record<Seat, string>;
  cards: Record<string, CardInfo>;
  rejection: string | null;
  onAct: (index: number) => void;
  onPass: () => void;
  onConcede: () => void;
}) {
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
  // Pending choices (who goes first, mulligan, effects) always show; card moves show for the picked card.
  const loose = actions.filter((action) => PENDING_FAMILIES.has(action.family));
  const forSelected = selectedId ? actions.filter((action) => action.cardId === selectedId) : [];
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
    <div className="mx-auto flex max-w-6xl flex-col gap-2 px-2 py-3 sm:px-4">
      <PlayerHud player={them} name={names[other]} active={view.turnSeat === other} deciding={view.actor === other} />
      <Row label={t("zone.theirPlay")} cards={them.play} cardsInfo={cards} actionableIds={NONE} selectedId={selectedId} onSelect={select} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#e8c46a]/25 py-2 text-sm">
        <span>{t("status.turn", { turn: view.turn, name: view.turnSeat ? names[view.turnSeat] : "—" })}</span>
        <strong role="status" className="text-[#f3d993]">{status}</strong>
        <span className="flex gap-2">
          {view.canPassTurn && !view.winner && (
            <button type="button" onClick={onPass} className="min-h-11 rounded border border-[#e8c46a] px-4 font-semibold text-[#f3d993] hover:bg-[#e8c46a]/15">
              {t("action.endTurn")}
            </button>
          )}
          {!view.winner && (
            <button
              type="button"
              onClick={() => (confirmingConcede ? onConcede() : setConfirmingConcede(true))}
              onBlur={() => setConfirmingConcede(false)}
              className={`min-h-11 rounded px-3 ${confirmingConcede ? "bg-red-800 text-white" : "text-[#f4ecd6]/70 hover:text-white"}`}
            >
              {t(confirmingConcede ? "action.confirmConcede" : "action.concede")}
            </button>
          )}
        </span>
      </div>

      {rejection && <p role="alert" className="rounded bg-red-900/60 px-3 py-2 text-sm">{t("status.rejected", { reason: rejection })}</p>}

      <Row label={t("zone.yourPlay")} cards={you.play} cardsInfo={cards} actionableIds={actionableIds} selectedId={selectedId} onSelect={select} />
      <PlayerHud player={you} name={names[me]} active={view.turnSeat === me} deciding={view.actor === me} />
      <Row label={t("zone.yourHand")} cards={you.hand} cardsInfo={cards} actionableIds={actionableIds} selectedId={selectedId} onSelect={select} />

      {(forSelected.length > 0 || loose.length > 0 || selectedInfo) && (
        <div className="grid gap-3 rounded-lg border border-[#e8c46a]/40 bg-[#0d173a] p-3 md:grid-cols-[1fr_2fr]">
          {selectedInfo ? (
            <div className="text-sm">
              <h2 className="font-['Cormorant_Garamond'] text-lg font-semibold italic text-[#f3d993]">{cardName(selectedInfo, "")}</h2>
              <p className="text-[#f4ecd6]/80">
                {t("card.summary", { cost: selectedInfo.cost, type: selectedInfo.cardType, ink: selectedInfo.inkType.join("/") })}
                {selectedCard?.strength !== undefined && ` · ${t("card.stats", { strength: selectedCard.strength, willpower: selectedCard.willpower ?? 0, lore: selectedCard.lore ?? 0 })}`}
              </p>
              {selectedInfo.text && <p className="mt-1 whitespace-pre-line">{selectedInfo.text}</p>}
            </div>
          ) : (
            <p className="text-sm text-[#f4ecd6]/70">{t("action.pickCard")}</p>
          )}
          <ul className="flex flex-col gap-1.5">
            {[...forSelected, ...loose.filter((action) => !forSelected.includes(action))].map((action) => (
              <li key={action.index}>
                <button
                  type="button"
                  onClick={() => run(action)}
                  className="min-h-11 w-full rounded border border-[#e8c46a]/50 px-3 py-1.5 text-left text-sm hover:bg-[#e8c46a]/15"
                >
                  {actionLabel(t, action, me, nameOf)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="text-sm text-[#f4ecd6]/80">
        <summary className="cursor-pointer py-2">{t("zone.discards")}</summary>
        <Row label={t("zone.yourDiscard")} cards={you.discard} cardsInfo={cards} actionableIds={NONE} selectedId={selectedId} onSelect={select} size="sm" />
        <Row label={t("zone.theirDiscard")} cards={them.discard} cardsInfo={cards} actionableIds={NONE} selectedId={selectedId} onSelect={select} size="sm" />
      </details>
    </div>
  );
}
