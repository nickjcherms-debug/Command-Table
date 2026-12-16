import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ActionView, CardInfo, CardSlot, CardView, PlayerView, Seat, SeatView } from "../engine/types";
import { FabCard } from "./FabCard";

export interface FabTableProps {
  view: SeatView;
  names: Record<Seat, string>;
  cards: Record<string, CardInfo>;
  rejection: string | null;
  onAct: (index: number) => void;
  onConcede: () => void;
}

/** Moves that keep the game going rather than use a card: shown as the big buttons. */
const FLOW_MOVES = new Set(["pass", "end-turn"]);

const firstLine = (label: string) => label.split("\n")[0]!;

/**
 * The Flesh and Blood table: both heroes in the margin, each side's equipment,
 * weapons, arena, arsenal and pitch, the combat chain between them, your hand
 * along the bottom, and the picked card's page with its actions on the right.
 * Display only: every number and every action comes from the engine's view.
 */
export function FabTable({ view, names, cards, rejection, onAct, onConcede }: FabTableProps) {
  const { t } = useTranslation("fab");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmingConcede, setConfirmingConcede] = useState(false);
  const me = view.seat;
  const other: Seat = me === "player_one" ? "player_two" : "player_one";
  const you = view.players[me];
  const them = view.players[other];

  const byId = useMemo(() => {
    const map = new Map<string, CardView>();
    const add = (slots: CardSlot[]) => {
      for (const slot of slots) if (slot) map.set(slot.id, slot);
    };
    for (const player of Object.values(view.players)) {
      const { head, chest, arms, legs } = player.equipment;
      add([player.hero, head, chest, arms, legs, ...player.weapons, ...player.hand, ...player.arsenal, ...player.pitch, ...player.graveyard, ...player.banished, ...player.arena]);
    }
    if (view.combat?.active) add([view.combat.active.attack, ...view.combat.active.defenders]);
    add(view.stack.map((item) => item.source));
    return map;
  }, [view]);

  const actions = view.actions;
  // Pass and a plain end of turn are the big buttons; ending the turn while
  // arsenaling a card belongs to that card.
  const isFlow = (action: ActionView) => FLOW_MOVES.has(action.move) && action.cardIds.length === 0;
  const flow = actions.filter(isFlow);
  const cardActions = actions.filter((action) => !isFlow(action));
  const actionableIds = new Set(cardActions.flatMap((action) => (action.cardIds.length === 1 ? action.cardIds : [])));
  const forSelected = selectedId ? cardActions.filter((action) => action.cardIds.length === 1 && action.cardIds[0] === selectedId) : [];
  const others = cardActions.filter((action) => !forSelected.includes(action));
  const selectedCard = selectedId ? byId.get(selectedId) : undefined;
  const selectedInfo = selectedCard ? cards[selectedCard.cardId] : undefined;

  const select = (id: string) => setSelectedId((current) => (current === id ? null : id));
  const run = (action: ActionView) => {
    setSelectedId(null);
    onAct(action.index);
  };
  const slot = (card: CardSlot, size: "sm" | "md" | "lg" = "md", key?: string) => (
    <FabCard
      key={key ?? card?.id}
      card={card}
      info={card ? cards[card.cardId] : undefined}
      actionable={card ? actionableIds.has(card.id) : false}
      selected={card ? selectedId === card.id : false}
      onSelect={card ? () => select(card.id) : undefined}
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

  const link = view.combat?.active ?? null;

  return (
    <div data-testid="fab-table" className="mx-auto flex max-w-[1500px] flex-col gap-3 px-2 py-3 sm:px-4">
      <div className="grid gap-3 lg:grid-cols-[240px_minmax(0,1fr)_300px]">
        {/* the margin: both heroes, the turn between them */}
        <aside className="order-1 flex flex-col gap-3 rounded-xl border border-[#8c2a24]/40 bg-[#120d0d]/80 p-3 sm:flex-row lg:order-none lg:flex-col lg:justify-between">
          <HeroPlate tour="hero-them" player={them} name={names[other]} active={view.activeSeat === other} deciding={view.actor === other} hero={slot(them.hero, "sm")} />
          <div className="flex flex-col items-center gap-1 text-center">
            <span className="text-xs text-[#eee3dc]/70">{t("status.turn", { turn: view.turn, name: view.activeSeat ? names[view.activeSeat] : "—" })}</span>
            <strong role="status" className="font-display text-xl text-[#ff8a7f]">{status}</strong>
            {view.ended && view.endReason && (
              <span className="text-xs text-[#eee3dc]/70">
                {view.endReason === "life" || view.endReason === "concede" ? t(`endReason.${view.endReason}`) : view.endReason}
              </span>
            )}
          </div>
          <HeroPlate tour="hud-you" player={you} name={names[me]} active={view.activeSeat === me} deciding={view.actor === me} hero={slot(you.hero, "sm")} />
        </aside>

        <main className="order-3 flex min-w-0 flex-col gap-2 lg:order-none">
          <Side label={t("zone.theirSide", { name: names[other] })} player={them} slot={slot} />

          <section aria-label={t("zone.combat")} data-tour="combat" data-explain="combat" className="flex min-h-[150px] flex-wrap items-center gap-3 rounded-xl border border-[#8c2a24]/50 bg-[#2a1f1f]/60 px-3 py-2">
            <span className="text-xs uppercase tracking-wide text-[#ff8a7f]">
              {view.combat?.open ? t("zone.chainLink", { n: Math.max(1, view.combat.linkNumber) }) : t("zone.noCombat")}
            </span>
            {link && (
              <span className="flex items-center gap-2">
                {slot(link.attack, "md", "attack")}
                <span className="text-sm">
                  {link.power !== undefined && <strong className="block text-lg text-[#ff8a7f]">{t("combat.power", { n: link.power })}</strong>}
                  {link.attacker && link.defender && t("combat.attacking", { attacker: names[link.attacker], defender: names[link.defender] })}
                </span>
                {link.defenders.length > 0 && <span aria-hidden="true" className="px-1 text-[#eee3dc]/60">⛨</span>}
                {link.defenders.map((card, i) => slot(card, "md", `defender-${card?.id ?? i}`))}
              </span>
            )}
            {view.stack.length > 0 && (
              <ol aria-label={t("zone.stack")} className="flex flex-col gap-1 text-sm">
                {view.stack.map((item, i) => (
                  <li key={`${item.source?.id ?? "layer"}-${i}`} className="rounded border border-[#8c2a24]/60 px-2 py-1">
                    {firstLine(item.label)}
                    {item.controller && <span className="text-[#eee3dc]/60"> · {names[item.controller]}</span>}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <Side label={t("zone.yourSide")} player={you} slot={slot} mine />

          <section aria-label={t("zone.yourHand")} data-tour="hand" data-explain="hand" className="flex min-h-[150px] items-center gap-2 overflow-x-auto rounded-xl border border-[#8c2a24]/40 bg-[#120d0d]/80 px-2 py-2">
            {you.hand.length === 0 && <span className="text-xs text-[#eee3dc]/40">{t("zone.yourHand")}</span>}
            {you.hand.map((card, i) => slot(card, "lg", card?.id ?? `hand-${i}`))}
          </section>
        </main>

        {/* the page: the picked card, then what you can do (above the board on phones) */}
        <aside data-tour="page" className="order-2 flex flex-col gap-3 rounded-xl border border-[#8c2a24]/40 bg-[#120d0d]/80 p-3 lg:order-none">
          {rejection && <p role="alert" className="rounded bg-red-900/60 px-3 py-2 text-sm">{t("status.rejected", { reason: rejection })}</p>}

          {flow.length > 0 && (
            <div data-tour="flow" className="flex flex-wrap gap-2">
              {flow.map((action) => (
                <button
                  key={action.index}
                  type="button"
                  onClick={() => run(action)}
                  title={action.label}
                  className="min-h-11 flex-1 rounded bg-[#8c2a24] px-3 font-semibold text-[#eee3dc] hover:bg-[#a8332b]"
                >
                  {firstLine(action.label)}
                </button>
              ))}
            </div>
          )}

          {selectedCard ? (
            <div className="text-sm">
              <h2 className="font-display text-lg text-[#ff8a7f]">{selectedInfo?.name ?? t("card.unknown")}</h2>
              {selectedInfo && <p className="text-[#eee3dc]/80">{selectedInfo.typeText}</p>}
              <p className="text-[#eee3dc]/80">
                {(["cost", "pitch", "power", "defense", "life", "intellect"] as const)
                  .filter((key) => selectedCard.stats[key] !== undefined)
                  .map((key) => t(`stat.${key}`, { n: selectedCard.stats[key] }))
                  .join(" · ")}
              </p>
              {selectedInfo?.text && <p className="mt-1 whitespace-pre-line">{selectedInfo.text}</p>}
            </div>
          ) : (
            view.actor === me && cardActions.length > 0 && <p className="text-sm text-[#eee3dc]/70">{t("action.pickCard")}</p>
          )}

          {forSelected.length > 0 && <ActionList actions={forSelected} onRun={run} label={t("action.forCard")} />}
          {others.length > 0 && <ActionList actions={others} onRun={run} label={t("action.all")} scroll />}

          <div className="flex justify-end lg:mt-auto">
            {!view.ended && (
              <button
                type="button"
                onClick={() => (confirmingConcede ? onConcede() : setConfirmingConcede(true))}
                onBlur={() => setConfirmingConcede(false)}
                className={`min-h-11 rounded px-3 text-sm ${confirmingConcede ? "bg-red-800 text-white" : "text-[#eee3dc]/70 hover:text-white"}`}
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

function ActionList({ actions, onRun, label, scroll = false }: { actions: ActionView[]; onRun: (action: ActionView) => void; label: string; scroll?: boolean }) {
  return (
    <section aria-label={label}>
      <h3 className="mb-1 text-xs uppercase tracking-wide text-[#ff8a7f]">{label}</h3>
      <ul className={`flex flex-col gap-1.5 ${scroll ? "max-h-[45vh] overflow-y-auto pr-1" : ""}`}>
        {actions.map((action) => (
          <li key={action.index}>
            <button
              type="button"
              onClick={() => onRun(action)}
              title={action.label}
              className="min-h-11 w-full rounded border border-[#8c2a24]/70 px-3 py-1.5 text-left text-sm hover:bg-[#8c2a24]/30"
            >
              <span className="line-clamp-2">{firstLine(action.label)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HeroPlate({ tour, player, name, active, deciding, hero }: { tour: string; player: PlayerView; name: string; active: boolean; deciding: boolean; hero: ReactNode }) {
  const { t } = useTranslation("fab");
  return (
    <div data-testid={`hud-${player.seat}`} data-tour={tour} data-explain="hero" className={`flex flex-1 items-center gap-3 rounded-lg border p-2 ${active ? "border-[#ff8a7f]" : "border-[#8c2a24]/40"}`}>
      {hero}
      <div className="flex min-w-0 flex-col gap-0.5 text-sm">
        <span className="flex flex-col font-display text-base leading-tight text-[#eee3dc]">
          <span className="truncate">{name}</span>
          {deciding && <span className="font-sans text-xs text-[#eee3dc]/70">{t("hud.deciding")}</span>}
        </span>
        <span data-explain="life" className="text-2xl font-bold tabular-nums text-[#ff8a7f]" aria-label={t("hud.lifeLabel", { n: player.life })}>
          {player.life}
          <span aria-hidden="true" className="ml-1 text-sm font-normal text-[#eee3dc]/70">♥</span>
        </span>
        <span data-explain="points" className="text-xs text-[#eee3dc]/80">{t("hud.points", { ap: player.actionPoints, res: player.resourcePoints })}</span>
        <span data-explain="counts" className="text-xs text-[#eee3dc]/70">
          {t("hud.counts", { hand: player.handCount, deck: player.deckCount, grave: player.graveyard.length })}
        </span>
      </div>
    </div>
  );
}

function Side({ label, player, slot, mine = false }: { label: string; player: PlayerView; slot: (card: CardSlot, size?: "sm" | "md" | "lg", key?: string) => ReactNode; mine?: boolean }) {
  const { t } = useTranslation("fab");
  const { head, chest, arms, legs } = player.equipment;
  const gear = [head, chest, arms, legs].filter((card): card is CardView => card !== null);
  const group = (explain: string, title: string, content: ReactNode, empty: boolean) => (
    <div data-explain={explain} className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wide text-[#eee3dc]/50">{title}</span>
      <div className="flex min-h-[90px] items-center gap-1.5">{empty ? <span className="text-xs text-[#eee3dc]/30">—</span> : content}</div>
    </div>
  );
  return (
    <section aria-label={label} className={`flex flex-wrap items-start gap-4 overflow-x-auto rounded-xl border border-[#8c2a24]/30 bg-[#1a1414]/80 px-3 py-2 ${mine ? "" : "opacity-95"}`}>
      {group("weapons", t("zone.weapons"), player.weapons.map((card, i) => slot(card, "sm", card?.id ?? `w${i}`)), player.weapons.length === 0)}
      {group("equipment", t("zone.equipment"), gear.map((card) => slot(card, "sm")), gear.length === 0)}
      {group("arena", t("zone.arena"), player.arena.map((card, i) => slot(card, "sm", card?.id ?? `a${i}`)), player.arena.length === 0)}
      {group("arsenal", t("zone.arsenal"), player.arsenal.map((card, i) => slot(card, "sm", card?.id ?? `ar${i}`)), player.arsenal.length === 0)}
      {group("pitch", t("zone.pitch"), player.pitch.map((card, i) => slot(card, "sm", card?.id ?? `p${i}`)), player.pitch.length === 0)}
      {group(
        "graveyard",
        t("zone.graveyard"),
        player.graveyard.length > 0 ? slot(player.graveyard[player.graveyard.length - 1]!, "sm", "grave-top") : null,
        player.graveyard.length === 0,
      )}
    </section>
  );
}
