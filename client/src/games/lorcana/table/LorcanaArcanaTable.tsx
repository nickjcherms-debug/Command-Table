import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ActionView, CardView, PlayerView, Seat } from "../engine/types";
import { MatchEffects } from "../../shared/hud/MatchEffects";
import { MatchLog } from "../../shared/hud/MatchLog";
import { SeatAvatar } from "../../shared/hud/SeatAvatar";
import { TurnTrack } from "../../shared/hud/TurnTrack";
import { MatchScene } from "../../shared/table/MatchScene";
import { ActionDock, ConcedeButton, HandFan, panel, Pile, Pips, primaryButton, quietButton, TableDialog } from "../../shared/table/tableKit";
import { actionLabel } from "./actionLabel";
import { ChoiceSheet } from "./ChoiceSheet";
import { CardFace } from "./CardFace";
import type { LorcanaTableProps } from "./LorcanaTable";
import { OpeningHand } from "./OpeningHand";
import { cardName, PENDING_FAMILIES, PHASES } from "./tableShared";
import { useChoice } from "./useChoice";

/**
 * The Arcana layout, an open storybook: the opponent's page on the left, yours
 * on the right (stacked on phones), each with its lore dial, ready and exerted
 * cards, inkwell, deck and discard. Your hand and moves sit below the book.
 * Display only: every number and every action comes from the engine's view.
 */
export function LorcanaArcanaTable({
  view,
  names,
  cards,
  rejection,
  onAct,
  onAlterHand,
  onChoose,
  onPass,
  onConcede,
  onToggleLayout,
}: LorcanaTableProps & { onToggleLayout: () => void }) {
  const { t } = useTranslation("lorcana");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [discardOf, setDiscardOf] = useState<Seat | null>(null);
  const me = view.seat;
  const other: Seat = me === "player_one" ? "player_two" : "player_one";
  const you = view.players[me];
  const them = view.players[other];

  const byId = useMemo(() => {
    const map = new Map<string, CardView>();
    for (const player of Object.values(view.players)) {
      for (const card of [...player.hand, ...player.play, ...player.inkwell, ...player.discard]) map.set(card.id, card);
    }
    // Looked-at cards and other cards an effect asks about, which no zone here shows.
    for (const card of view.choices.flatMap((choice) => choice.cards)) if (card.definitionId && !map.get(card.id)?.definitionId) map.set(card.id, card);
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
  const anyInk = actions.some((action) => action.family === "putCardIntoInkwell");
  const listed = [...forSelected, ...loose.filter((action) => !forSelected.includes(action))];
  const mulligan = actions.some((action) => action.family === "alterHand");
  const selectedCard = selectedId ? byId.get(selectedId) : undefined;
  const selectedInfo = selectedCard?.definitionId ? cards[selectedCard.definitionId] : undefined;

  const asked = useChoice(view);
  const { choice } = asked;
  const select = (id: string) => {
    if (choice && asked.canToggle(id)) {
      asked.toggle(id);
      setSelectedId(id); // its text stays readable while choosing
    } else setSelectedId((current) => (current === id ? null : id));
  };
  const choiceSheet = choice && (
    <ChoiceSheet
      asked={{ ...asked, choice }}
      others={view.choices.filter((other) => other !== choice)}
      viewer={me}
      cards={cards}
      nameOf={nameOf}
      ownerOf={(id) => [you, them].find((player) => player.play.some((card) => card.id === id))?.seat}
      onAnswer={(choiceId, answer) => {
        setSelectedId(null);
        onChoose(choiceId, answer);
      }}
    />
  );
  const run = (action: ActionView) => {
    setSelectedId(null);
    onAct(action.index);
  };

  const status = view.winner
    ? t(view.winner === me ? "status.won" : "status.lost")
    : view.actor === me
      ? t("status.yourDecision")
      : t("status.waiting", { name: view.actor ? names[view.actor] : names[other] });

  const face = (card: CardView, size?: "sm" | "md") => (
    <CardFace
      key={card.id}
      card={card}
      info={card.definitionId ? cards[card.definitionId] : undefined}
      actionable={choice ? asked.canToggle(card.id) : actionableIds.has(card.id)}
      selected={choice ? asked.picks.includes(card.id) : selectedId === card.id}
      onSelect={() => select(card.id)}
      size={size}
    />
  );
  const page = (player: PlayerView) => {
    const mine = player.seat === me;
    const name = names[player.seat];
    const top = player.discard[player.discard.length - 1];
    const row = (label: string, list: CardView[], minHeight: string) => (
      <div role="group" aria-label={label} className={`rounded-lg border border-(--m-line) bg-(--m-zone) px-2 pb-1.5 ${minHeight}`}>
        <span aria-hidden="true" className="text-[11px] font-bold text-(--m-dim)">{label}</span>
        <div className="flex items-center gap-2 overflow-x-auto px-1 py-1">{list.map((card) => face(card))}</div>
      </div>
    );
    return (
      <section aria-label={t(mine ? "zone.yourPlay" : "zone.theirPlay")} className="flex min-w-0 flex-1 flex-col gap-1.5 p-2 sm:p-4 lg:gap-2">
        <header data-testid={`hud-${player.seat}`} data-hud-seat={player.seat} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SeatAvatar name={name} mine={mine} />
              <h2 className={`truncate font-grimoire text-xl font-bold lg:text-3xl ${view.turnSeat === player.seat ? "underline decoration-2 underline-offset-4" : ""}`}>{name}</h2>
            </div>
            <p className="text-xs text-(--m-dim)">{[t("hud.hand", { n: player.handCount }), view.actor === player.seat ? t("hud.deciding") : null].filter(Boolean).join(" · ")}</p>
          </div>
          <LoreDial player={player} name={name} mine={mine} />
        </header>
        {row(t("dock.ready"), player.play.filter((card) => !card.exerted), "min-h-[calc(var(--m-card)*1.4+2.2rem)]")}
        {row(t("dock.exerted"), player.play.filter((card) => card.exerted), `min-h-[calc(var(--m-card)+2.2rem)] ${player.play.some((card) => card.exerted) ? "" : "max-lg:hidden"}`)}
        <div className="flex items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span aria-hidden="true" className="text-[11px] font-bold text-(--m-dim)">{t("dock.inkwell")} {player.inkAvailable}/{player.inkTotal}</span>
            <Pips ready={player.inkAvailable} total={player.inkTotal} label={t("hud.inkLabel", { available: player.inkAvailable, total: player.inkTotal })} className="h-6 w-5 rounded-[50%_50%_50%_50%/60%_60%_40%_40%]" />
            {mine && view.actor === me && !mulligan && <span className="text-xs text-(--m-dim)">{t(anyInk ? "dock.inkPick" : "dock.inkNone")}</span>}
          </div>
          <div className="flex gap-2">
            <Pile label={t("dock.deck")} count={player.deckCount} />
            <Pile label={t("dock.discard")} count={player.discard.length} onOpen={() => setDiscardOf(player.seat)}>
              {top && <img src={(top.definitionId && cards[top.definitionId]?.imageUrl) || undefined} alt="" className="block aspect-[5/7] w-full rounded-md bg-(--m-back-a) object-cover" />}
            </Pile>
          </div>
        </div>
      </section>
    );
  };

  const details = selectedInfo && (
    <div className="text-sm">
      <h2 className="pr-10 font-grimoire text-xl font-bold">{cardName(selectedInfo, "")}</h2>
      <p className="text-xs text-(--m-dim)">
        {t("card.summary", { cost: selectedInfo.cost, type: selectedInfo.cardType, ink: selectedInfo.inkType.join("/") })}
            {selectedInfo.cardType.toLowerCase() === "character" && selectedCard?.strength !== undefined && ` · ${t("card.stats", { strength: selectedCard.strength, willpower: selectedCard.willpower ?? 0, lore: selectedCard.lore ?? 0 })}`}
      </p>
      {selectedInfo.text && <p className="mt-1 whitespace-pre-line">{selectedInfo.text}</p>}
    </div>
  );
  const sheet = choiceSheet || details || listed.length > 0 ? (
    <>
      {choiceSheet}
      {details}
      {listed.map((action, i) => (
        <button key={action.index} type="button" onClick={() => run(action)} className={`${i === 0 && !choice ? primaryButton : quietButton} text-left`}>{actionLabel(t, action, me, nameOf)}</button>
      ))}
    </>
  ) : null;

  return (
    <MatchScene scene="lorcana" testId="lorcana-arcana" className="gap-2 lg:justify-between">
      <div className="mx-auto flex flex-wrap items-center justify-center gap-3 text-sm text-(--m-chip-ink) max-lg:px-20">
        <span>{t("status.turn", { turn: view.turn, name: view.turnSeat ? names[view.turnSeat] : "—" })}</span>
        <TurnTrack phases={PHASES} current={view.phase ?? ""} label={(phase) => t(`phase.${phase}`, { defaultValue: phase })} />
        <strong role="status" className="rounded-full bg-(--m-accent) px-3 py-1 text-(--m-on-accent)">{status}</strong>
      </div>
      {rejection && <p role="alert" className="mx-auto rounded bg-red-900 px-3 py-2 text-sm text-white">{t("status.rejected", { reason: rejection })}</p>}
      <div className="storybook flex flex-1 flex-col divide-y divide-(--m-line) lg:flex-none lg:flex-row lg:divide-x lg:divide-y-0">
        {page(them)}
        {page(you)}
      </div>

      <div className="flex flex-col gap-2 lg:mr-[18rem] lg:flex-row lg:items-end">
        <div className="order-last flex gap-2 lg:order-first lg:flex-col">
          <button type="button" onClick={onToggleLayout} className={quietButton}>{t("layout.classic")}</button>
          {!view.winner && <ConcedeButton label={t("action.concede")} confirmLabel={t("action.confirmConcede")} onConcede={onConcede} />}
        </div>
        {mulligan ? (
          <div className="min-w-0 flex-1 text-(--m-chip-ink) lg:[--m-card:5rem]"><OpeningHand key={me} cards={you.hand} cardsInfo={cards} onInspect={setSelectedId} onConfirm={onAlterHand} />{details && <div className={`${panel} mt-2 p-3 lg:hidden`}>{details}</div>}</div>
        ) : (
          <HandFan label={t("zone.yourHand")}>{you.hand.map((card) => face(card))}</HandFan>
        )}
      </div>

      <div className={mulligan ? "hidden lg:block" : "contents"}>
      <ActionDock sheet={sheet} closeLabel={t("dock.close")} onClose={selectedInfo ? () => setSelectedId(null) : undefined}>
        {view.canPassTurn && !view.winner && <button type="button" onClick={onPass} className={`${sheet ? quietButton : primaryButton} flex-1`}>{t("action.endTurn")}</button>}
      </ActionDock>
      </div>

      {discardOf && (
        <TableDialog title={t(discardOf === me ? "zone.yourDiscard" : "zone.theirDiscard")} closeLabel={t("dock.close")} onClose={() => setDiscardOf(null)}>
          <div className="flex flex-wrap gap-2">{[...view.players[discardOf].discard].reverse().map((card) => face({ ...card, exerted: false }))}</div>
        </TableDialog>
      )}
      <MatchEffects moment={view} cues={view.cues} seat={me} names={names} turnSeat={view.turnSeat} winner={view.winner} />
      <MatchLog lines={view.log} names={names} seat={me} />
    </MatchScene>
  );
}

/** A player's lore as a ring filling toward the goal. */
function LoreDial({ player, name, mine }: { player: PlayerView; name: string; mine: boolean }) {
  const { t } = useTranslation("lorcana");
  const share = player.loreToWin > 0 ? Math.min(player.lore / player.loreToWin, 1) * 100 : 0;
  return (
    <div
      role="img"
      aria-label={`${name}: ${t("hud.loreLabel", { lore: player.lore, goal: player.loreToWin })}`}
      className="grid h-14 w-14 shrink-0 place-items-center rounded-full lg:h-20 lg:w-20"
      style={{ background: `conic-gradient(${mine ? "#b8862c" : "#8b6fc0"} ${share}%, #d9ccb0 ${share}%)` }}
    >
      <span className="grid h-11 w-11 place-items-center rounded-full bg-(--m-chip) text-center font-grimoire text-2xl font-bold leading-none tabular-nums text-(--m-chip-ink) lg:h-16 lg:w-16 lg:text-3xl"><span>{player.lore}<span className="block font-sans text-[11px] font-semibold max-lg:hidden">/ {player.loreToWin}</span></span></span>
    </div>
  );
}
