import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { MatchEffects } from "../../shared/hud/MatchEffects";
import { MatchLog } from "../../shared/hud/MatchLog";
import { SeatAvatar } from "../../shared/hud/SeatAvatar";
import { TurnTrack } from "../../shared/hud/TurnTrack";
import { MatchScene } from "../../shared/table/MatchScene";
import { ActionDock, CardBack, ConcedeButton, HandFan, panel, Pile, Pips, primaryButton, quietButton, TableDialog } from "../../shared/table/tableKit";
import type { ActionView, CardInfo, CardView, PlayerView, PromptAnswer, Seat, SeatView } from "../engine/types";
import { visibleCards } from "../engine/visible";
import { OnePieceCard } from "./OnePieceCard";
import { PromptSheet } from "./PromptSheet";

export interface OnePieceTableProps {
  view: SeatView;
  names: Record<Seat, string>;
  cards: Record<string, CardInfo>;
  rejection: string | null;
  onAct: (index: number) => void;
  onAnswer: (answer: PromptAnswer) => void;
  onConcede: () => void;
}

const PHASES = ["setup", "refresh", "draw", "don", "main", "battle", "end", "finished"] as const;
/** The phases of a turn, for the turn track. */
const TURN_PHASES = PHASES.filter((phase) => phase !== "setup" && phase !== "finished");
const STEPS = ["declare", "block", "counter", "damage", "complete"] as const;
const END_REASONS = ["leaderDamage", "emptyDeck", "concession", "effectWin", "draw"] as const;
const JANKEN = ["rock", "paper", "scissors"] as const;
const known = <T extends string>(list: readonly T[], value: string | null | undefined): T | undefined => list.find((each) => each === value);

/**
 * The One Piece table, set on a ship's deck: the opponent across the water,
 * your Leader at the rail, Life on the left, deck and trash on the right, DON!!
 * and Stage in view, and your hand below. Display only: every number, action
 * and question comes from the engine's view.
 */
export function OnePieceTable({ view, names, cards, rejection, onAct, onAnswer, onConcede }: OnePieceTableProps) {
  const { t } = useTranslation("onepiece");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Picks belong to one table state; a new question starts empty.
  const [picks, setPicks] = useState<{ stateId: number; ids: string[] }>({ stateId: -1, ids: [] });
  const [open, setOpen] = useState<Seat | null>(null);
  const me = view.seat;
  const other: Seat = me === "player_one" ? "player_two" : "player_one";
  const you = view.players[me];
  const them = view.players[other];
  const byId = useMemo(() => new Map(visibleCards(view).flatMap((card) => (card.id ? [[card.id, card] as const] : []))), [view]);
  const nameOf = (id: string | undefined) => {
    const cardId = id ? byId.get(id)?.cardId : undefined;
    return (cardId && cards[cardId]?.name) || t("match.card.unknown");
  };

  const { prompt, actions, battle } = view;
  const picked = picks.stateId === view.stateId ? picks.ids : [];
  const toggle = (id: string) => {
    if (!prompt) return;
    const ids = picked.includes(id) ? picked.filter((each) => each !== id) : prompt.max === 1 ? [id] : picked.length < prompt.max ? [...picked, id] : picked;
    setPicks({ stateId: view.stateId, ids });
  };
  const picking = prompt !== null && !["confirm", "chooseOption", "orderCards"].includes(prompt.kind);
  const optionIds = new Set(picking ? prompt.options.map((option) => option.id) : []);

  const ofCard = (action: ActionView) => action.sourceId !== undefined && byId.has(action.sourceId);
  const flow = actions.filter((action) => !ofCard(action));
  const actionable = new Set(actions.filter(ofCard).map((action) => action.sourceId!));
  const forSelected = selectedId ? actions.filter((action) => action.sourceId === selectedId) : [];
  const attackOn = new Map(forSelected.flatMap((action) => (action.kind === "declareAttack" && action.targetId ? [[action.targetId, action] as const] : [])));
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const run = (action: ActionView) => {
    setSelectedId(null);
    onAct(action.index);
  };
  const press = (id: string) => {
    if (optionIds.has(id)) return toggle(id);
    const attack = attackOn.get(id);
    if (attack) return run(attack);
    setSelectedId((current) => (current === id ? null : id));
  };
  const label = (action: ActionView): string => {
    switch (action.kind) {
      case "declareAttack":
        return t("match.move.attack", { target: nameOf(action.targetId) });
      case "chooseFirstPlayer":
        return t(action.targetId === me ? "match.move.goFirst" : "match.move.goSecond");
      case "chooseJoKenPo": {
        const hand = known(JANKEN, action.option);
        return hand ? t(`match.move.${hand}`) : action.label;
      }
      case "playCard":
      case "attachDon":
      case "activateEffect":
      case "mulligan":
      case "keepHand":
      case "startGame":
      case "endTurn":
        return t(`match.move.${action.kind}`);
      default:
        return action.label;
    }
  };
  const slot = (card: CardView, key: string | number, className?: string) => (
    <OnePieceCard
      key={card.id ?? key}
      card={card}
      info={card.cardId ? cards[card.cardId] : undefined}
      actionable={card.id !== null && (actionable.has(card.id) || optionIds.has(card.id))}
      target={card.id !== null && attackOn.has(card.id)}
      selected={card.id !== null && (selectedId === card.id || picked.includes(card.id))}
      onSelect={card.id ? () => press(card.id!) : undefined}
      className={className}
    />
  );

  const phase = known(PHASES, view.phase);
  const step = known(STEPS, battle?.step);
  // A pending decision can advance before the battle snapshot does.
  const battleStatus = prompt ? prompt.title : step && t(`match.battle.step.${step}`);
  const status = view.winner
    ? t(view.winner === me ? "match.status.won" : "match.status.lost")
    : view.ended
      ? t("match.status.ended")
      : view.actor === me
        ? t(prompt ? "match.status.question" : "match.status.yourDecision")
        : t("match.status.waiting", { name: names[view.actor ?? other] });
  const endReason = known(END_REASONS, view.endReason);

  const life = (player: PlayerView) => (
    <div role="img" aria-label={t("match.hud.lifeLabel", { n: player.life.length })} className="flex items-center gap-1 lg:flex-col">
      <span className="flex lg:flex-col">
        {player.life.length === 0 && <span className="block aspect-[5/7] w-(--m-pile) rounded-md border border-dashed border-(--m-line)" />}
        {player.life.map((_, i) => (
          <span key={i} className={i === 0 ? "" : "-ml-[calc(var(--m-pile)*.72)] lg:-mt-[calc(var(--m-pile)*1.02)] lg:ml-0"}><CardBack /></span>
        ))}
      </span>
      <span aria-hidden="true" className="text-xs font-bold">{t("match.hud.life")} {player.life.length}</span>
    </div>
  );
  const piles = (player: PlayerView) => {
    const top = player.trash[player.trash.length - 1];
    return (
      <div className="flex gap-2">
        <Pile label={t("match.hud.deck")} count={player.deckCount} />
        <Pile label={t("match.zone.trash")} count={player.trash.length} onOpen={() => setOpen(player.seat)}>
          {top && <OnePieceCard card={{ ...top, rested: false, power: null, cost: null }} info={top.cardId ? cards[top.cardId] : undefined} className="w-full" />}
        </Pile>
        <Pile label="DON!!" count={player.don.deck} />
      </div>
    );
  };
  const characters = (player: PlayerView) => (
    <div role="group" aria-label={t("match.zone.characters")} className="flex items-center justify-center gap-1 rounded-xl border border-(--m-line) bg-(--m-zone) p-1.5 sm:gap-3 lg:p-2">
      {player.characters.map((card, i) => (card ? slot(card, i) : <span key={i} aria-hidden="true" className="aspect-[5/7] w-(--m-card) shrink-0 rounded-md border border-dashed border-(--m-line)" />))}
    </div>
  );
  const captain = (player: PlayerView, mine: boolean) => (
    <div className="flex items-center justify-center gap-3">
      <div className="flex flex-1 justify-end">
        {player.stage ? slot(player.stage, "stage", "w-[calc(var(--m-card)*.86)]") : (
          <span className="grid aspect-[5/7] w-[calc(var(--m-card)*.86)] place-items-center rounded-md border border-dashed border-(--m-line) text-[11px] font-semibold">{t("match.zone.stage")}</span>
        )}
      </div>
      {slot(player.leader, "leader", mine ? "w-[calc(var(--m-card)*1.12)]" : "w-(--m-card)")}
      <div className="min-w-0 flex-1">
        <div data-testid={`hud-${player.seat}`} data-hud-seat={player.seat} className={`${panel} w-fit max-w-full px-2 py-1 text-xs sm:px-3 sm:py-1.5 ${view.turnSeat === player.seat ? "border-(--m-accent)" : ""}`}>
          <strong className="flex items-center gap-1.5 text-sm"><SeatAvatar name={names[player.seat]} mine={mine} /><span className="truncate">{names[player.seat]}</span></strong>
          {!mine && <span className="block">{t("match.hud.hand", { n: player.handCount })}</span>}
          <span className="block">{t("match.hud.don", player.don)}</span>
          <span className={mine ? "lg:hidden" : ""}><Pips ready={player.don.active} total={player.don.active + player.don.rested} label={t("match.hud.don", player.don)} className="h-3 w-2.5 rounded-xs" /></span>
        </div>
      </div>
    </div>
  );

  const info = selected?.cardId ? cards[selected.cardId] : undefined;
  const sheet = prompt ? (
    <PromptSheet key={view.stateId} prompt={prompt} cards={cards} picked={picked} onToggle={toggle} onAnswer={onAnswer} />
  ) : selected ? (
    <div className="flex flex-col gap-2 text-sm">
      <h2 className="pr-10 font-display text-base">{info?.name ?? t("match.card.unknown")}</h2>
      {info && (
        <p className="text-(--m-dim)">
          {[
            t(`match.cardType.${info.type}`),
            selected.cost !== null ? t("match.stat.cost", { n: selected.cost }) : null,
            selected.power !== null ? t("match.stat.power", { n: selected.power }) : null,
            info.counter !== undefined ? t("match.stat.counter", { n: info.counter }) : null,
            info.traits?.join(" / "),
          ].filter(Boolean).join(" · ")}
        </p>
      )}
      {info?.text && <p className="whitespace-pre-line">{info.text}</p>}
      {info && !info.playable && <p className="text-(--m-accent)">{t("match.card.noRules")}</p>}
      {forSelected.map((action, i) => (
        <button key={action.index} type="button" onClick={() => run(action)} className={i === 0 ? primaryButton : quietButton}>{label(action)}</button>
      ))}
    </div>
  ) : null;
  const skipped = view.skipped.map((id) => cards[id]?.name ?? id);
  const side = "grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 lg:grid-cols-[15rem_minmax(0,1fr)_15rem]";

  return (
    <MatchScene scene="onepiece" testId="onepiece-table" className="gap-2 lg:justify-between lg:gap-1">
      <section aria-label={t("match.zone.theirSide", { name: names[other] })} className={side}>
        <div className="lg:justify-self-end">{life(them)}</div>
        <div className="justify-self-end lg:order-last lg:justify-self-start">{piles(them)}</div>
        <div className="col-span-2 flex flex-col gap-1 lg:col-span-1">{characters(them)}{captain(them, false)}</div>
      </section>

      <section aria-label={t("match.zone.battle")} className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-sm">
        <span className="text-xs font-semibold">{t("match.status.turn", { turn: view.turn, name: names[view.turnSeat] })}</span>
        <TurnTrack phases={TURN_PHASES} current={phase ?? ""} label={(each) => t(`match.phase.${each as (typeof PHASES)[number]}`)} />
        <strong role="status" className="rounded-full bg-(--m-chip) px-3 py-1 text-(--m-accent)">{status}</strong>
        {endReason && <span className="text-xs">{t(`match.finish.${endReason}`)}</span>}
        {battle && (
          <span className="rounded-lg bg-(--m-accent) px-3 py-1 font-bold text-(--m-on-accent)">
            {t("match.battle.line", { attacker: nameOf(battle.attackerId), attack: battle.attackPower, defender: nameOf(battle.blockerId ?? battle.targetId), defense: battle.defensePower })}
            {battle.counter > 0 && ` · ${t("match.battle.counter", { n: battle.counter })}`}
            {battleStatus && <span className="block text-xs font-semibold" aria-live="polite">{battleStatus}</span>}
          </span>
        )}
      </section>
      {rejection && <p role="alert" className="mx-auto rounded bg-red-900 px-3 py-2 text-sm text-white">{t("match.status.rejected", { reason: rejection })}</p>}
      {skipped.length > 0 && <p className="mx-auto rounded bg-(--m-chip) px-3 py-1 text-xs">{t("match.skipped", { cards: skipped.join(", ") })}</p>}

      <section aria-label={t("match.zone.yourSide")} className={side}>
        <div className="col-span-2 flex flex-col gap-1 lg:order-2 lg:col-span-1">{captain(you, true)}{characters(you)}</div>
        <div className="flex items-center gap-3 lg:order-1 lg:justify-self-end">
          <div className={`${panel} w-32 p-2.5 max-lg:hidden`}>
            <strong aria-hidden="true" className="mb-2 block font-display">DON!!</strong>
            <Pips turned ready={you.don.active} total={you.don.active + you.don.rested} label={t("match.hud.don", you.don)} className="h-6 w-4.5 rounded" />
          </div>
          {life(you)}
        </div>
        <div className="justify-self-end lg:order-3 lg:justify-self-start">{piles(you)}</div>
      </section>

      <div className="flex flex-col gap-2 lg:mr-[18rem] lg:flex-row lg:items-end">
        <div className="order-last flex gap-2 lg:order-first lg:flex-col">
          {!view.ended && <ConcedeButton label={t("match.action.concede")} confirmLabel={t("match.action.confirmConcede")} onConcede={onConcede} />}
        </div>
        <HandFan label={t("match.zone.yourHand")}>{you.hand.map((card, i) => slot(card, `hand-${i}`))}</HandFan>
      </div>

      <ActionDock sheet={sheet} closeLabel={t("match.close")} onClose={prompt ? undefined : () => setSelectedId(null)}>
        {flow.map((action, i) => (
          <button key={action.index} type="button" onClick={() => run(action)} className={`${action.kind === "endTurn" || i > 0 ? quietButton : primaryButton} flex-1`}>{label(action)}</button>
        ))}
        {!sheet && actionable.size > 0 && <p className="order-first basis-full rounded-lg bg-(--m-chip) px-3 py-2 text-xs">{t("match.action.pickCard")}</p>}
      </ActionDock>

      <MatchEffects moment={view} cues={view.cues} seat={me} names={names} turnSeat={view.turnSeat} winner={view.winner} />
      <MatchLog lines={view.log} names={names} seat={me} />
      {open !== null && (
        <TableDialog title={t("match.zone.trashOf", { name: names[open] })} closeLabel={t("match.close")} onClose={() => setOpen(null)}>
          <div className="flex flex-wrap gap-2">
            {[...view.players[open].trash].reverse().map((card, i) => (
              <OnePieceCard key={card.id ?? i} card={{ ...card, rested: false }} info={card.cardId ? cards[card.cardId] : undefined} onSelect={() => { setSelectedId(card.id); setOpen(null); }} />
            ))}
          </div>
        </TableDialog>
      )}
    </MatchScene>
  );
}
