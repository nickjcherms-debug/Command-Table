import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ActionKind, ActionView, CardInfo, CardView, PlayerView, Seat, SeatView } from "../engine/types";
import { GundamCard } from "./GundamCard";

export interface GundamTableProps {
  view: SeatView;
  names: Record<Seat, string>;
  cards: Record<string, CardInfo>;
  rejection: string | null;
  onAct: (index: number) => void;
  onConcede: () => void;
}

/** Actions that answer the game rather than use a card: shown as the big buttons. */
const FLOW_KINDS = new Set<ActionKind>(["passActionStep", "passBattleAction", "passBlock", "passTurn", "chooseFirstPlayer", "alterHand"]);
/** Actions led by one card of yours (deploy, play, attack, block, use, pair). */
const CARD_KINDS = new Set<ActionKind>(["deployUnit", "deployBase", "playCommand", "assignPilot", "playCommandAsPilot", "enterBattle", "declareBlock", "activateAbility"]);

/**
 * The Gundam table: both players' shields, resources and counts in the margin,
 * each side's base and units, the battle between them, your resource area and
 * hand along the bottom, and the picked card with its actions on the right.
 * Display only: every number and every action comes from the engine's view.
 */
export function GundamTable({ view, names, cards, rejection, onAct, onConcede }: GundamTableProps) {
  const { t } = useTranslation("gundam");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmingConcede, setConfirmingConcede] = useState(false);
  const me = view.seat;
  const other: Seat = me === "player_one" ? "player_two" : "player_one";
  const you = view.players[me];
  const them = view.players[other];

  const byId = useMemo(() => {
    const map = new Map<string, CardView>();
    for (const player of Object.values(view.players)) {
      for (const card of [...player.hand, ...player.battlefield, ...player.base, ...player.resources]) map.set(card.id, card);
    }
    return map;
  }, [view]);

  const nameOf = (id: string) => {
    const cardId = view.known[id];
    return (cardId && cards[cardId]?.name) || t("card.unknown");
  };
  const list = (ids: string[]) => ids.map(nameOf).join(", ");

  const label = (action: ActionView): string => {
    const [lead, ...rest] = action.cardIds;
    switch (action.kind) {
      case "chooseFirstPlayer":
        return t("move.chooseFirstPlayer", { name: action.firstSeat ? names[action.firstSeat] : "—" });
      case "alterHand":
        return t(action.redraw ? "move.redraw" : "move.keep");
      case "resolveEffect":
        if (action.option !== undefined) return action.option;
        if (action.optional !== undefined) return t(action.optional ? "move.yes" : "move.no");
        return action.cardIds.length > 0 ? t("move.choose", { cards: list(action.cardIds) }) : t("move.confirm");
      case "discardToHandLimit":
        return t("move.discard", { cards: list(action.cardIds) });
      case "enterBattle":
        return action.target === "direct"
          ? t("move.attackPlayer", { card: nameOf(lead!), name: names[other] })
          : t("move.attackUnit", { card: nameOf(lead!), target: list(rest) });
      case "assignPilot":
      case "playCommandAsPilot":
        return t("move.pair", { card: nameOf(lead!), target: list(rest) });
      case "deployUnit":
      case "deployBase":
      case "playCommand":
      case "activateAbility": {
        const base = t(`move.${action.kind}`, { card: nameOf(lead!) });
        return rest.length > 0 ? t("move.withTargets", { action: base, cards: list(rest) }) : base;
      }
      default:
        return t(`move.${action.kind}`);
    }
  };

  const actions = view.actions;
  const isFlow = (action: ActionView) => FLOW_KINDS.has(action.kind) || (action.kind === "resolveEffect" && action.cardIds.length === 0);
  const flow = actions.filter(isFlow);
  const cardActions = actions.filter((action) => !isFlow(action));
  const leadOf = (action: ActionView) => (CARD_KINDS.has(action.kind) ? action.cardIds[0] : undefined);
  const actionableIds = new Set(cardActions.flatMap((action) => leadOf(action) ?? []));
  const forSelected = selectedId ? cardActions.filter((action) => leadOf(action) === selectedId) : [];
  const others = cardActions.filter((action) => !forSelected.includes(action));
  const selectedCard = selectedId ? byId.get(selectedId) : undefined;
  const selectedInfo = selectedCard ? cards[selectedCard.cardId] : undefined;
  const promptInfo = view.prompt?.sourceCardId ? cards[view.prompt.sourceCardId] : undefined;

  const select = (id: string) => setSelectedId((current) => (current === id ? null : id));
  const run = (action: ActionView) => {
    setSelectedId(null);
    onAct(action.index);
  };
  const slot = (card: CardView, size: "sm" | "md" | "lg" = "md") => (
    <GundamCard
      key={card.id}
      card={card}
      info={cards[card.cardId]}
      pilot={card.pilotId ? nameOf(card.pilotId) : undefined}
      actionable={actionableIds.has(card.id)}
      selected={selectedId === card.id}
      onSelect={() => select(card.id)}
      size={size}
    />
  );

  const status = view.winner
    ? t(view.winner === me ? "status.won" : "status.lost")
    : view.ended
      ? t("status.ended")
      : view.actor === me
        ? t("status.yourDecision")
        : t("status.waiting", { name: view.actor ? names[view.actor] : names[other] });

  const combat = view.combat;

  return (
    <div data-testid="gundam-table" className="mx-auto flex max-w-[1500px] flex-col gap-3 px-2 py-3 sm:px-4">
      <div className="grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)_300px]">
        <aside className="order-1 flex flex-col gap-3 rounded-xl border border-[#2b5d99]/40 bg-[#0b1626]/80 p-3 sm:flex-row lg:order-none lg:flex-col lg:justify-between">
          <Plate player={them} name={names[other]} active={view.turnSeat === other} deciding={view.actor === other} />
          <div className="flex flex-col items-center gap-1 text-center">
            <span className="text-xs text-[#e6eef8]/70">{t("status.turn", { turn: view.turn, name: view.turnSeat ? names[view.turnSeat] : "—" })}</span>
            {view.phase && <span className="text-xs text-[#e6eef8]/50">{[view.phase, view.step].filter(Boolean).join(" · ")}</span>}
            <strong role="status" className="font-display text-xl text-[#7cc4ff]">{status}</strong>
            {view.ended && view.endReason && <span className="text-xs text-[#e6eef8]/70">{view.endReason}</span>}
          </div>
          <Plate player={you} name={names[me]} active={view.turnSeat === me} deciding={view.actor === me} />
        </aside>

        <main className="order-3 flex min-w-0 flex-col gap-2 lg:order-none">
          <Side label={t("zone.theirSide", { name: names[other] })} player={them} slot={slot} />

          <section aria-label={t("zone.battle")} className="flex min-h-[110px] flex-wrap items-center gap-3 rounded-xl border border-[#2b5d99]/50 bg-[#13243a]/60 px-3 py-2">
            <span className="text-xs uppercase tracking-wide text-[#7cc4ff]">{combat ? t("zone.battleStage", { stage: combat.stage }) : t("zone.noBattle")}</span>
            {combat && (
              <span className="flex items-center gap-2 text-sm">
                {byId.get(combat.attacker) && slot(byId.get(combat.attacker)!, "md")}
                <span>
                  {combat.target === "direct"
                    ? t("combat.direct", { card: nameOf(combat.attacker) })
                    : t("combat.versus", { card: nameOf(combat.attacker), target: nameOf(combat.target) })}
                  {combat.blocker && <span className="block text-[#e6eef8]/70">{t("combat.blocked", { card: nameOf(combat.blocker) })}</span>}
                </span>
              </span>
            )}
          </section>

          <Side label={t("zone.yourSide")} player={you} slot={slot} />

          <section aria-label={t("zone.yourHand")} className="flex min-h-[150px] items-center gap-2 overflow-x-auto rounded-xl border border-[#2b5d99]/40 bg-[#0b1626]/80 px-2 py-2">
            {you.hand.length === 0 && <span className="text-xs text-[#e6eef8]/40">{t("zone.yourHand")}</span>}
            {you.hand.map((card) => slot(card, "lg"))}
          </section>
        </main>

        <aside className="order-2 flex flex-col gap-3 rounded-xl border border-[#2b5d99]/40 bg-[#0b1626]/80 p-3 lg:order-none">
          {rejection && <p role="alert" className="rounded bg-red-900/60 px-3 py-2 text-sm">{t("status.rejected", { reason: rejection })}</p>}

          {view.prompt && view.actor === me && (
            <div className="rounded border border-[#7cc4ff]/60 p-2 text-sm">
              {promptInfo && <h2 className="font-display text-base text-[#7cc4ff]">{promptInfo.name}</h2>}
              <p className="whitespace-pre-line">{view.prompt.text}</p>
            </div>
          )}

          {flow.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {flow.map((action) => (
                <button
                  key={action.index}
                  type="button"
                  onClick={() => run(action)}
                  className="min-h-11 flex-1 rounded bg-[#1f4e8c] px-3 font-semibold text-[#e6eef8] hover:bg-[#2763ad]"
                >
                  {label(action)}
                </button>
              ))}
            </div>
          )}

          {selectedCard ? (
            <div className="text-sm">
              <h2 className="font-display text-lg text-[#7cc4ff]">{selectedInfo?.name ?? t("card.unknown")}</h2>
              {selectedInfo && (
                <p className="text-[#e6eef8]/80">
                  {[
                    t(`type.${selectedInfo.type}`, { defaultValue: selectedInfo.type }),
                    selectedInfo.level !== undefined ? t("stat.level", { n: selectedInfo.level }) : null,
                    selectedInfo.cost !== undefined ? t("stat.cost", { n: selectedInfo.cost }) : null,
                    selectedCard.ap !== undefined ? t("stat.ap", { n: selectedCard.ap }) : null,
                    selectedCard.hp !== undefined ? t("stat.hp", { n: selectedCard.hp }) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              {selectedCard.keywords.length > 0 && <p className="text-[#7cc4ff]">{selectedCard.keywords.join(" · ")}</p>}
              {selectedInfo?.text && <p className="mt-1 whitespace-pre-line">{selectedInfo.text}</p>}
            </div>
          ) : (
            view.actor === me && actionableIds.size > 0 && <p className="text-sm text-[#e6eef8]/70">{t("action.pickCard")}</p>
          )}

          {forSelected.length > 0 && <ActionList actions={forSelected} label={label} onRun={run} title={t("action.forCard")} />}
          {others.length > 0 && <ActionList actions={others} label={label} onRun={run} title={t("action.all")} scroll />}

          <div className="flex justify-end lg:mt-auto">
            {!view.ended && (
              <button
                type="button"
                onClick={() => (confirmingConcede ? onConcede() : setConfirmingConcede(true))}
                onBlur={() => setConfirmingConcede(false)}
                className={`min-h-11 rounded px-3 text-sm ${confirmingConcede ? "bg-red-800 text-white" : "text-[#e6eef8]/70 hover:text-white"}`}
              >
                {t(confirmingConcede ? "action.confirmConcede" : "action.concede")}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function ActionList({ actions, label, onRun, title, scroll = false }: { actions: ActionView[]; label: (action: ActionView) => string; onRun: (action: ActionView) => void; title: string; scroll?: boolean }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-1 text-xs uppercase tracking-wide text-[#7cc4ff]">{title}</h3>
      <ul className={`flex flex-col gap-1.5 ${scroll ? "max-h-[45vh] overflow-y-auto pr-1" : ""}`}>
        {actions.map((action) => (
          <li key={action.index}>
            <button
              type="button"
              onClick={() => onRun(action)}
              className="min-h-11 w-full rounded border border-[#2b5d99]/70 px-3 py-1.5 text-left text-sm hover:bg-[#1f4e8c]/30"
            >
              <span className="line-clamp-2">{label(action)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Plate({ player, name, active, deciding }: { player: PlayerView; name: string; active: boolean; deciding: boolean }) {
  const { t } = useTranslation("gundam");
  return (
    <div data-testid={`hud-${player.seat}`} className={`flex flex-1 flex-col gap-0.5 rounded-lg border p-2 text-sm ${active ? "border-[#7cc4ff]" : "border-[#2b5d99]/40"}`}>
      <span className="font-display text-base text-[#e6eef8]">
        {name}
        {deciding && <span className="ml-2 text-xs text-[#e6eef8]/70">{t("hud.deciding")}</span>}
      </span>
      <span className="text-2xl font-bold tabular-nums text-[#7cc4ff]" aria-label={t("hud.shieldsLabel", { n: player.shieldCount })}>
        {player.shieldCount}
        <span aria-hidden="true" className="ml-1 text-sm font-normal text-[#e6eef8]/70">⛨</span>
      </span>
      <span className="text-xs text-[#e6eef8]/80">{t("hud.resources", { n: player.resourceCount, deck: player.resourceDeckCount })}</span>
      <span className="text-xs text-[#e6eef8]/70">{t("hud.counts", { hand: player.handCount, deck: player.deckCount, trash: player.trashCount })}</span>
    </div>
  );
}

function Side({ label, player, slot }: { label: string; player: PlayerView; slot: (card: CardView, size?: "sm" | "md" | "lg") => ReactNode }) {
  const { t } = useTranslation("gundam");
  const group = (title: string, content: ReactNode, empty: boolean) => (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wide text-[#e6eef8]/50">{title}</span>
      <div className="flex min-h-[90px] items-center gap-2">{empty ? <span className="text-xs text-[#e6eef8]/30">—</span> : content}</div>
    </div>
  );
  return (
    <section aria-label={label} className="flex flex-wrap items-start gap-4 overflow-x-auto rounded-xl border border-[#2b5d99]/30 bg-[#0e1a2b]/80 px-3 py-2">
      {group(t("zone.base"), player.base.map((card) => slot(card, "sm")), player.base.length === 0)}
      {group(t("zone.units"), player.battlefield.map((card) => slot(card, "md")), player.battlefield.length === 0)}
      {group(t("zone.resources"), player.resources.map((card) => slot(card, "sm")), player.resources.length === 0)}
    </section>
  );
}
