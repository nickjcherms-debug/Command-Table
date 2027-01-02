import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { MatchEffects } from "../../shared/hud/MatchEffects";
import { MatchLog } from "../../shared/hud/MatchLog";
import { SeatAvatar } from "../../shared/hud/SeatAvatar";
import { TurnTrack } from "../../shared/hud/TurnTrack";
import { MatchScene } from "../../shared/table/MatchScene";
import { ActionDock, ConcedeButton, HandFan, panel, Pile, Pips, primaryButton, quietButton } from "../../shared/table/tableKit";
import type { ActionKind, ActionView, CardInfo, CardView, PlayerView, Seat, SeatView } from "../engine/types";
import { GundamCard } from "./GundamCard";

/** The engine's phases of a turn, in order. */
const PHASES = ["start-phase", "draw-phase", "resource-phase", "main-phase", "battle-phase", "end-phase"];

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
 * The Gundam table as a cockpit: a console per player with shields, base and
 * resources, both battle areas on the radar between them, and your hand below.
 * Display only: every number and every action comes from the engine's view.
 */
export function GundamTable({ view, names, cards, rejection, onAct, onConcede }: GundamTableProps) {
  const { t } = useTranslation("gundam");
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
  // Moves no card on the table leads to: listed on their own.
  const others = cardActions.filter((action) => !byId.has(leadOf(action) ?? ""));
  const selectedCard = selectedId ? byId.get(selectedId) : undefined;
  const selectedInfo = selectedCard ? cards[selectedCard.cardId] : undefined;
  const promptInfo = view.prompt?.sourceCardId ? cards[view.prompt.sourceCardId] : undefined;

  const select = (id: string) => setSelectedId((current) => (current === id ? null : id));
  const run = (action: ActionView) => {
    setSelectedId(null);
    onAct(action.index);
  };
  const slot = (card: CardView, size: "sm" | "md" = "md") => (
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

  const playerConsole = (player: PlayerView) => (
    <div data-testid={`hud-${player.seat}`} data-hud-seat={player.seat} data-side={player.seat === me ? "yours" : "theirs"} className={`${panel} flex flex-wrap items-start gap-x-4 gap-y-1.5 p-2 text-xs lg:w-60 lg:shrink-0 lg:p-3 ${view.turnSeat === player.seat ? "border-(--m-accent)" : ""}`}>
      <p className="flex basis-full items-center gap-1.5 text-sm font-bold">
        <SeatAvatar name={names[player.seat]} mine={player.seat === me} />
        <span className="truncate">{names[player.seat]}</span>
        {view.actor === player.seat && <span className="text-xs text-(--m-accent)">{" · "}{t("hud.deciding")}</span>}
      </p>
      <div className="flex flex-col gap-1">
        <Pips ready={player.shieldCount} total={Math.max(player.shieldCount, 6)} label={t("hud.shieldsLabel", { n: player.shieldCount })} className="h-7 w-4 -skew-x-12 rounded-xs lg:h-[5.4dvh] lg:w-7" />
        <span aria-hidden="true" className="font-bold">{t("hud.shieldsLabel", { n: player.shieldCount })}</span>
      </div>
      <div role="group" aria-label={t("zone.base")} className="flex gap-1">
        {player.base.length === 0 ? <span className="grid aspect-[5/7] w-(--m-pile) place-items-center rounded-md border border-dashed border-(--m-line)">{t("zone.base")}</span> : player.base.map((card) => slot(card, "sm"))}
      </div>
      <div className="flex min-w-24 flex-1 flex-col gap-1 lg:basis-0">
        <span className="font-bold">{t("zone.resources")}</span>
        <Pips ready={player.resources.filter((card) => !card.exhausted).length} total={player.resourceCount} label={t("hud.resources", { n: player.resourceCount, deck: player.resourceDeckCount })} className="h-4 w-3 rounded-xs lg:h-5 lg:w-4" />
        <span>{t("hud.resources", { n: player.resourceCount, deck: player.resourceDeckCount })}</span>
        {player.resources.length > 0 && (
          <details>
            <summary className="cursor-pointer text-(--m-accent)">
              {t("hud.resourceReady")} {player.resources.filter((card) => !card.exhausted).length}
              {" · "}{t("hud.resourceRested")} {player.resources.filter((card) => card.exhausted).length}
            </summary>
            <ul>
              {player.resources.map((card) => (
                <li key={card.id}>
                  {cards[card.cardId]?.name ?? card.cardId} · {t(card.exhausted ? "hud.resourceRested" : "hud.resourceReady")}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
  const piles = (player: PlayerView) => (
    <div className="flex gap-3 lg:w-60 lg:gap-2 lg:shrink-0 lg:justify-center">
      <Pile label={t("zone.deck")} count={player.deckCount} />
      <Pile label={t("zone.trash")} count={player.trashCount} />
      {player.seat !== me && <Pile label={t("zone.hand")} count={player.handCount} />}
    </div>
  );
  // A paired pilot is named on its unit; it takes no slot of its own unless it can act.
  const paired = new Set([...you.battlefield, ...them.battlefield].map((card) => card.pilotId));
  const units = (player: PlayerView) => {
    const shown = player.battlefield.filter((card) => !paired.has(card.id) || actionableIds.has(card.id));
    return (
    <div role="group" aria-label={t("zone.units")} className="flex min-w-0 flex-1 items-center justify-center-safe self-stretch gap-1.5 overflow-x-auto rounded-xl border border-(--m-line) bg-(--m-zone) p-2 sm:gap-3">
      {shown.map((card) => slot(card, "md"))}
      {Array.from({ length: Math.max(0, 6 - shown.length) }, (_, i) => <span key={i} aria-hidden="true" className="aspect-[5/7] w-(--m-card) shrink-0 rounded-md border border-dashed border-(--m-line)" />)}
    </div>
    );
  };
  const usable = view.actor === me ? you.resources.filter((card) => actionableIds.has(card.id)) : [];

  const sheet = (view.prompt && view.actor === me) || selectedCard || others.length > 0 ? (
    <>
      {view.prompt && view.actor === me && (
        <div className="text-sm">
          {promptInfo && <h2 className="pr-10 font-display text-base text-(--m-accent)">{promptInfo.name}</h2>}
          <p className="whitespace-pre-line pr-10">{view.prompt.text}</p>
        </div>
      )}
      {selectedCard && (
        <div className="text-sm">
          <h2 className="pr-10 font-display text-lg text-(--m-accent)">{selectedInfo?.name ?? t("card.unknown")}</h2>
          {selectedInfo && (
            <p className="text-(--m-dim)">
              {[
                t(`type.${selectedInfo.type}`, { defaultValue: selectedInfo.type }),
                selectedInfo.level !== undefined ? t("stat.level", { n: selectedInfo.level }) : null,
                selectedInfo.cost !== undefined ? t("stat.cost", { n: selectedInfo.cost }) : null,
                selectedCard.ap !== undefined ? t("stat.ap", { n: selectedCard.ap }) : null,
                selectedCard.hp !== undefined ? t("stat.hp", { n: selectedCard.hp }) : null,
              ].filter(Boolean).join(" · ")}
            </p>
          )}
          {selectedCard.keywords.length > 0 && <p className="text-(--m-accent)">{selectedCard.keywords.join(" · ")}</p>}
          {selectedInfo?.text && <p className="mt-1 whitespace-pre-line">{selectedInfo.text}</p>}
        </div>
      )}
      {forSelected.length > 0 && <ActionList actions={forSelected} label={label} onRun={run} title={t("action.forCard")} />}
      {others.length > 0 && <ActionList actions={others} label={label} onRun={run} title={t("action.all")} />}
    </>
  ) : null;

  return (
    <MatchScene scene="gundam" testId="gundam-table" className="gap-2 lg:justify-between">
      <section aria-label={t("zone.theirSide", { name: names[other] })} className="flex flex-col gap-2 lg:flex-row-reverse lg:items-center">
        {playerConsole(them)}
        {units(them)}
        {piles(them)}
      </section>

      <section aria-label={t("zone.battle")} className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-lg bg-(--m-accent) px-3 py-1.5 text-center text-sm font-semibold text-(--m-on-accent)">
        <span>{t("status.turn", { turn: view.turn, name: view.turnSeat ? names[view.turnSeat] : "—" })}</span>
        <TurnTrack
          phases={PHASES}
          current={view.phase}
          label={(phase) => t(`phase.${phase}`, { defaultValue: phase })}
          detail={view.step ? t(`step.${view.step}`, { defaultValue: view.step }) : undefined}
        />
        <strong role="status" className="text-base">{status}</strong>
        {view.ended && view.endReason && <span>{view.endReason}</span>}
        {combat && (
          <span>
            {combat.target === "direct"
              ? t("combat.direct", { card: nameOf(combat.attacker) })
              : t("combat.versus", { card: nameOf(combat.attacker), target: nameOf(combat.target) })}
            {combat.blocker && ` · ${t("combat.blocked", { card: nameOf(combat.blocker) })}`}
          </span>
        )}
      </section>
      {rejection && <p role="alert" className="mx-auto rounded bg-red-900 px-3 py-2 text-sm text-white">{t("status.rejected", { reason: rejection })}</p>}

      <section aria-label={t("zone.yourSide")} className="flex flex-col-reverse gap-2 lg:flex-row lg:items-center">
        {playerConsole(you)}
        {units(you)}
        {piles(you)}
      </section>

      <div className="flex flex-col gap-2 lg:mr-[18rem] lg:flex-row lg:items-end">
        {!view.ended && <div className="order-last lg:order-first"><ConcedeButton label={t("action.concede")} confirmLabel={t("action.confirmConcede")} onConcede={onConcede} /></div>}
        <HandFan label={t("zone.yourHand")}>
          {you.hand.map((card) => slot(card))}
          {/* a resource with an action of its own (an EX Resource) must be reachable */}
          {usable.map((card) => slot(card, "sm"))}
        </HandFan>
      </div>

      <ActionDock sheet={sheet} closeLabel={t("close")} onClose={selectedCard ? () => setSelectedId(null) : undefined}>
        {!sheet && view.actor === me && actionableIds.size > 0 && <p className="basis-full rounded-lg bg-(--m-chip) px-3 py-2 text-xs">{t("action.pickCard")}</p>}
        {flow.map((action, i) => (
          <button key={action.index} type="button" onClick={() => run(action)} className={`${i === 0 && !sheet ? primaryButton : quietButton} flex-1`}>{label(action)}</button>
        ))}
      </ActionDock>
      <MatchEffects moment={view} cues={view.cues} seat={me} names={names} turnSeat={view.turn > 0 ? view.turnSeat : null} winner={view.winner} />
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
