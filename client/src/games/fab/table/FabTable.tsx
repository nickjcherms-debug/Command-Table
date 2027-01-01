import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { MatchEffects } from "../../shared/hud/MatchEffects";
import { MatchLog } from "../../shared/hud/MatchLog";
import { SeatAvatar } from "../../shared/hud/SeatAvatar";
import { TurnTrack } from "../../shared/hud/TurnTrack";
import { MatchScene } from "../../shared/table/MatchScene";
import { ActionDock, ConcedeButton, HandFan, panel, Pile, primaryButton, quietButton, TableDialog } from "../../shared/table/tableKit";
import type { ActionView, CardInfo, CardSlot, CardView, PlayerView, Seat, SeatView } from "../engine/types";
import { FabCard } from "./FabCard";

/** The engine's phases of a turn, in order. */
const PHASES = ["start", "action", "end"];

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
const labelOf = (action: ActionView) => firstLine(action.label);

/**
 * The Flesh and Blood table, set in a forge: the opponent's zones along the
 * top, the combat chain in the middle, your zones and hero below, your hand
 * along the bottom. Display only: every number and every action comes from the
 * engine's view.
 */
export function FabTable({ view, names, cards, rejection, onAct, onConcede }: FabTableProps) {
  const { t } = useTranslation("fab");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pile, setPile] = useState<{ title: string; list: CardSlot[] } | null>(null);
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
  // Moves that picking one card can't reach: listed on their own.
  const others = cardActions.filter((action) => action.cardIds.length !== 1 || !byId.has(action.cardIds[0]!));
  const selectedCard = selectedId ? byId.get(selectedId) : undefined;
  const selectedInfo = selectedCard ? cards[selectedCard.cardId] : undefined;

  const select = (id: string) => setSelectedId((current) => (current === id ? null : id));
  const run = (action: ActionView) => {
    setSelectedId(null);
    onAct(action.index);
  };
  const slot = (card: CardSlot, size: "sm" | "md" | "lg" | "fill" = "md", key?: string) => (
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

  const hero = (player: PlayerView) => {
    const { head, chest, arms, legs } = player.equipment;
    return (
      <div data-testid={`hud-${player.seat}`} data-hud-seat={player.seat} className={`${panel} flex items-center gap-3 p-2 ${view.activeSeat === player.seat ? "border-(--m-accent)" : ""}`}>
        <div className="relative shrink-0">
          {slot(player.hero, "md")}
          {/* on the card's corner, so the name keeps its room */}
          <span className="pointer-events-none absolute -left-1 -top-1"><SeatAvatar name={names[player.seat]} mine={player.seat === me} /></span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center gap-2">
            <span role="img" aria-label={t("hud.lifeLabel", { n: player.life })} className="grid h-11 min-w-11 place-items-center rounded-full bg-(--m-accent) px-2 text-xl font-bold tabular-nums text-(--m-on-accent) lg:h-14 lg:min-w-14 lg:text-2xl">{player.life}</span>
            <span className="min-w-0 text-xs leading-tight">
              <strong className="block truncate text-sm">{names[player.seat]}</strong>
              {view.actor === player.seat && <span className="block text-(--m-accent)">{t("hud.deciding")}</span>}
              <span className="block">{t("hud.points", { ap: player.actionPoints, res: player.resourcePoints })}</span>
              <span className="block">{t("hud.hand", { n: player.handCount })}</span>
            </span>
          </div>
          <div role="group" aria-label={t("zone.equipment")} className="grid max-w-52 grid-cols-4 gap-1">
            {[head, chest, arms, legs].map((gear, i) => (gear ? slot(gear, "fill") : <span key={i} aria-hidden="true" className="aspect-[5/7] rounded border border-dashed border-(--m-line)" />))}
          </div>
        </div>
      </div>
    );
  };
  const group = (title: string, list: CardSlot[], key: string) => (
    <div role="group" aria-label={title} className="flex shrink-0 flex-col items-center gap-0.5">
      <div className="flex gap-1">
        {list.length === 0 ? <span className="aspect-[5/7] w-(--m-pile) rounded-md border border-dashed border-(--m-line)" /> : list.map((card, i) => slot(card, "sm", card?.id ?? `${key}${i}`))}
      </div>
      <span aria-hidden="true" className="text-[11px] font-bold">{title}</span>
    </div>
  );
  // Clear of the hero panel's width on the other side, so both rows line up on the middle.
  const zones = (player: PlayerView, clear: string) => {
    const topOf = (list: CardSlot[]) => {
      const top = list[list.length - 1];
      return top ? <FabCard card={{ ...top, tapped: false, stats: {}, counters: [] }} info={cards[top.cardId]} size="fill" /> : undefined;
    };
    const open = (title: string, list: CardSlot[]) => () => setPile({ title: `${names[player.seat]}: ${title}`, list: [...list].reverse() });
    return (
      <div className={`flex min-w-0 items-start gap-3 overflow-x-auto p-1 lg:flex-1 lg:justify-center-safe ${clear}`}>
        {group(t("zone.weapons"), player.weapons, "w")}
        {group(t("zone.arsenal"), player.arsenal, "ar")}
        {group(t("zone.pitch"), player.pitch, "p")}
        {player.arena.length > 0 && group(t("zone.arena"), player.arena, "a")}
        <Pile label={t("zone.graveyard")} count={player.graveyard.length} onOpen={open(t("zone.graveyard"), player.graveyard)}>{topOf(player.graveyard)}</Pile>
        {/* every banished card, not only the top one: some can be played from here */}
        {group(t("zone.banished"), player.banished, "b")}
        <Pile label={t("zone.deck")} count={player.deckCount} />
      </div>
    );
  };

  const sheet = selectedCard || others.length > 0 ? (
    <>
      {selectedCard && (
        <div className="text-sm">
          <h2 className="pr-10 font-display text-lg text-(--m-accent)">{selectedInfo?.name ?? t("card.unknown")}</h2>
          {selectedInfo && <p className="text-(--m-dim)">{selectedInfo.typeText}</p>}
          <p className="text-(--m-dim)">
            {(["cost", "pitch", "power", "defense", "life", "intellect"] as const)
              .filter((key) => selectedCard.stats[key] !== undefined)
              .map((key) => t(`stat.${key}`, { n: selectedCard.stats[key] }))
              .join(" · ")}
          </p>
          {selectedInfo?.text && <p className="mt-1 whitespace-pre-line">{selectedInfo.text}</p>}
        </div>
      )}
      {forSelected.length > 0 && <ActionList actions={forSelected} onRun={run} label={labelOf} title={t("action.forCard")} />}
      {others.length > 0 && <ActionList actions={others} onRun={run} label={labelOf} title={t("action.all")} />}
    </>
  ) : null;

  return (
    <MatchScene scene="fab" testId="fab-table" className="gap-2 lg:justify-between">
      <section aria-label={t("zone.theirSide", { name: names[other] })} className="flex flex-col gap-2 lg:flex-row-reverse lg:items-start">
        <div className="lg:w-68 lg:shrink-0">{hero(them)}</div>
        {zones(them, "xl:pl-68")}
      </section>

      <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
        <span>{t("status.turn", { turn: view.turn, name: view.activeSeat ? names[view.activeSeat] : "—" })}</span>
        <TurnTrack
          phases={PHASES}
          current={view.phase}
          label={(phase) => t(`phase.${phase}`, { defaultValue: phase })}
          detail={view.combat?.open ? t(`step.${view.combat.step}`, { defaultValue: view.combat.step }) : undefined}
        />
        <strong role="status" className="rounded-full bg-(--m-chip) px-3 py-1 text-(--m-accent)">{status}</strong>
        {view.ended && view.endReason && (
          <span className="text-xs">{view.endReason === "life" || view.endReason === "concede" ? t(`endReason.${view.endReason}`) : view.endReason}</span>
        )}
      </div>
      {rejection && <p role="alert" className="mx-auto rounded bg-red-900 px-3 py-2 text-sm text-white">{t("status.rejected", { reason: rejection })}</p>}

      <section aria-label={t("zone.combat")} className="flex min-h-[calc(var(--m-card)*1.6)] flex-wrap lg:min-h-[calc(var(--m-card)*2.5)] items-center justify-center gap-3">
        <strong className="font-display text-base">{view.combat?.open ? t("zone.chainLink", { n: Math.max(1, view.combat.linkNumber) }) : t("zone.noCombat")}</strong>
        {view.combat && view.combat.closedLinks > 0 && (
          <span aria-hidden="true" className="flex">
            {Array.from({ length: view.combat.closedLinks }, (_, i) => <span key={i} className="-ml-2 h-6 w-11 rounded-full border-4 border-[#b9b0a0] first:ml-0 lg:-ml-4 lg:h-12 lg:w-24 lg:border-8" />)}
          </span>
        )}
        {link && (
          <span className="flex flex-wrap items-center justify-center gap-3">
            {slot(link.attack, "lg", "attack")}
            <span className="max-w-48 text-sm">
              {link.power !== undefined && (link.defense === undefined || link.damage === undefined ? (
                <strong className="block text-2xl text-(--m-accent) lg:text-4xl">{t("combat.power", { n: link.power })}</strong>
              ) : (
                <>
                  <strong role="img" aria-label={t("combat.score", { power: link.power, defense: link.defense })} className="block whitespace-nowrap text-2xl tabular-nums lg:text-4xl">⚔{link.power} <span className="text-(--m-dim)">–</span> ⛨{link.defense}</strong>
                  <strong className="block text-(--m-accent)">{link.damage > 0 ? t("combat.through", { n: link.damage }) : t("combat.blocked")}</strong>
                </>
              ))}
              {link.attacker && link.defender && t("combat.attacking", { attacker: names[link.attacker], defender: names[link.defender] })}
            </span>
            {link.defenders.map((card, i) => slot(card, "md", `defender-${card?.id ?? i}`))}
          </span>
        )}
        {view.stack.length > 0 && (
          <ol aria-label={t("zone.stack")} className="flex max-w-64 flex-col gap-1 text-sm">
            {view.stack.map((item, i) => (
              <li key={`${item.source?.id ?? "layer"}-${i}`} className={`${panel} px-2 py-1`}>
                {firstLine(item.label)}
                {item.controller && <span className="text-(--m-dim)"> · {names[item.controller]}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-label={t("zone.yourSide")} className="flex flex-col-reverse gap-2 lg:flex-row lg:items-end">
        <div className="lg:w-68 lg:shrink-0">{hero(you)}</div>
        {zones(you, "xl:pr-68")}
      </section>

      <div className="flex flex-col gap-2 lg:mr-[18rem] lg:flex-row lg:items-end">
        {!view.ended && <div className="order-last lg:order-first"><ConcedeButton label={t("action.concede")} confirmLabel={t("action.confirmConcede")} onConcede={onConcede} /></div>}
        <HandFan label={t("zone.yourHand")}>
          {you.hand.map((card, i) => (
            <span key={card?.id ?? `hand-${i}`} className="flex w-(--m-card) flex-col items-center gap-1">
              {card?.stats.pitch !== undefined && (
                <span className="rounded bg-(--m-chip) px-2 text-xs font-semibold tabular-nums">{t("stat.pitch", { n: card.stats.pitch })}</span>
              )}
              {slot(card)}
            </span>
          ))}
        </HandFan>
      </div>

      <ActionDock sheet={sheet} closeLabel={t("close")} onClose={selectedCard ? () => setSelectedId(null) : undefined}>
        {!sheet && view.actor === me && cardActions.length > 0 && <p className="basis-full rounded-lg bg-(--m-chip) px-3 py-2 text-xs">{t("action.pickCard")}</p>}
        {flow.map((action, i) => (
          <button key={action.index} type="button" onClick={() => run(action)} title={action.label} className={`${i === 0 ? primaryButton : quietButton} flex-1`}>{firstLine(action.label)}</button>
        ))}
      </ActionDock>

      {pile && (
        <TableDialog title={pile.title} closeLabel={t("close")} onClose={() => setPile(null)}>
          <div className="flex flex-wrap gap-2">{pile.list.map((card, i) => <FabCard key={card?.id ?? i} card={card} info={card ? cards[card.cardId] : undefined} actionable={card ? actionableIds.has(card.id) : false} onSelect={card ? () => { setSelectedId(card.id); setPile(null); } : undefined} />)}</div>
        </TableDialog>
      )}
      <MatchEffects moment={view} cues={view.cues} seat={me} names={names} turnSeat={view.activeSeat} winner={view.winner} />
      <MatchLog lines={view.log} names={names} seat={me} />
    </MatchScene>
  );
}

function ActionList({ actions, onRun, label, title }: { actions: ActionView[]; onRun: (action: ActionView) => void; label: (action: ActionView) => string; title: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-1.5">
      <h3 className="text-xs font-bold text-(--m-dim)">{title}</h3>
      {actions.map((action) => (
        <button key={action.index} type="button" onClick={() => onRun(action)} title={label(action)} className={`${quietButton} py-1.5 text-left`}>
          <span className="line-clamp-2">{label(action)}</span>
        </button>
      ))}
    </section>
  );
}
