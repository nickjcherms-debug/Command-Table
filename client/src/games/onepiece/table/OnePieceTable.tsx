import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ActionView, CardInfo, LogEntry, PlayerView, ProjectedCard, PromptAnswer, PromptView, Seat, SeatView } from "../engine/types";
import { CARD_SIZES, type CardSize } from "./cardSizes";
import { OnePieceCard } from "./OnePieceCard";

export interface OnePieceTableProps {
  view: SeatView;
  names: Record<Seat, string>;
  cards: Record<string, CardInfo>;
  rejection: string | null;
  onAct: (index: number) => void;
  onAnswer: (answer: PromptAnswer) => void;
  onConcede: () => void;
}

const labelOf = (action: ActionView) => (action.targetName ? `${action.label} → ${action.targetName}` : action.label);

/**
 * The One Piece table: the other side on top (Life, Leader, Character area,
 * Stage, DON!!), the battle between, your side and your hand below, and on the
 * right the engine's question or the picked card's page with what it can do.
 * Display only: every number, action and question comes from the engine's view.
 */
export function OnePieceTable({ view, names, cards, rejection, onAct, onAnswer, onConcede }: OnePieceTableProps) {
  const { t } = useTranslation("onepiece");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmingConcede, setConfirmingConcede] = useState(false);
  const me = view.seat;
  const other: Seat = me === "south" ? "north" : "south";
  const you = view.players[me];
  const them = view.players[other];

  const byId = useMemo(() => {
    const map = new Map<string, ProjectedCard>();
    for (const player of Object.values(view.players)) {
      for (const card of [player.leader, player.stage, ...player.characters, ...player.hand, ...player.trash]) {
        if (card?.instanceId) map.set(card.instanceId, card);
      }
    }
    return map;
  }, [view]);

  const actions = view.actions;
  // Moves that belong to no card on the table (setup choices, ending the turn) are the big buttons.
  const isFlow = (action: ActionView) => !action.sourceId || !byId.has(action.sourceId);
  const flow = actions.filter(isFlow);
  const cardActions = actions.filter((action) => !isFlow(action));
  const actionableIds = new Set(cardActions.map((action) => action.sourceId!));
  const forSelected = selectedId ? cardActions.filter((action) => action.sourceId === selectedId) : [];
  const selectedCard = selectedId ? byId.get(selectedId) : undefined;
  const selectedInfo = selectedCard?.cardId ? cards[selectedCard.cardId] : undefined;

  const select = (id: string) => setSelectedId((current) => (current === id ? null : id));
  const run = (action: ActionView) => {
    setSelectedId(null);
    onAct(action.index);
  };
  const slot = (card: ProjectedCard | null, size: CardSize = "md", key?: string) =>
    card ? (
      <OnePieceCard
        key={key ?? card.instanceId ?? undefined}
        card={card}
        info={card.cardId ? cards[card.cardId] : undefined}
        actionable={card.instanceId ? actionableIds.has(card.instanceId) : false}
        selected={card.instanceId ? selectedId === card.instanceId : false}
        onSelect={card.instanceId ? () => select(card.instanceId!) : undefined}
        size={size}
      />
    ) : (
      <EmptySlot key={key} size={size} />
    );

  const status = view.winner
    ? t(view.winner === me ? "status.won" : "status.lost")
    : view.ended
      ? t("status.ended")
      : view.actor === me
        ? view.prompt
          ? t("status.question")
          : t("status.yourDecision")
        : t("status.waiting", { name: view.actor ? names[view.actor] : names[other] });

  const battle = view.battle;
  const attacker = battle ? byId.get(battle.attackerId) : undefined;
  const target = battle ? byId.get(battle.targetId) : undefined;

  return (
    <div data-testid="onepiece-table" className="mx-auto flex max-w-[1500px] flex-col gap-3 px-2 py-3 sm:px-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <main className="order-2 flex min-w-0 flex-col gap-2 lg:order-none">
          <Side label={t("zone.theirSide", { name: names[other] })} player={them} name={names[other]} active={view.activeSeat === other} deciding={view.actor === other} slot={slot} />

          <section aria-label={t("zone.battle")} data-tour="battle" data-explain="battle" className="flex min-h-[110px] flex-wrap items-center gap-3 rounded-xl border border-[#f2c14e]/30 bg-[#13263b]/70 px-3 py-2">
            <span className="flex flex-col text-xs text-[#f3ead8]/70">
              <span>{t("status.turn", { turn: view.turn, name: names[view.activeSeat] })}</span>
              <span className="uppercase tracking-wide text-[#f2c14e]">{t(`phase.${phaseKey(view.phase)}`)}</span>
            </span>
            {battle && battle.step !== "complete" ? (
              <span className="flex flex-wrap items-center gap-2">
                {slot(attacker ?? null, "sm", "battle-attacker")}
                <span className="text-sm">
                  <strong className="block text-lg tabular-nums text-[#f2c14e]">
                    {battle.attackPower} <span className="text-[#f3ead8]/60">{t("battle.vs")}</span> {battle.defensePower + battle.counterTotal}
                  </strong>
                  <span className="text-xs text-[#f3ead8]/70">
                    {t(`battle.step.${battle.step}`)}
                    {battle.counterTotal > 0 && ` · ${t("battle.counter", { n: battle.counterTotal })}`}
                  </span>
                </span>
                {slot(target ?? null, "sm", "battle-target")}
              </span>
            ) : (
              <span className="text-xs text-[#f3ead8]/40">{t("battle.none")}</span>
            )}
          </section>

          <Side label={t("zone.yourSide")} player={you} name={names[me]} active={view.activeSeat === me} deciding={view.actor === me} slot={slot} mine />

          <section aria-label={t("zone.yourHand")} data-tour="hand" data-explain="hand" className="flex min-h-[150px] items-center gap-2 overflow-x-auto rounded-xl border border-[#f2c14e]/30 bg-[#0d1b2a]/80 px-2 py-2">
            {you.hand.length === 0 && <span className="text-xs text-[#f3ead8]/40">{t("zone.yourHand")}</span>}
            {you.hand.map((card, i) => slot(card, "lg", card.instanceId ?? `hand-${i}`))}
          </section>
        </main>

        {/* the page: the question, or the picked card and what it can do (above the board on phones) */}
        <aside className="order-1 flex flex-col gap-3 rounded-xl border border-[#f2c14e]/30 bg-[#0d1b2a]/90 p-3 lg:order-none">
          <strong role="status" className="font-display text-xl text-[#f2c14e]">{status}</strong>
          {view.ended && view.finishReason && <span className="text-xs text-[#f3ead8]/70">{t(`finish.${finishKey(view.finishReason)}`)}</span>}
          {rejection && <p role="alert" className="rounded bg-red-900/60 px-3 py-2 text-sm">{t("status.rejected", { reason: rejection })}</p>}

          {view.prompt && <PromptPanel key={view.prompt.id} prompt={view.prompt} byId={byId} cards={cards} onAnswer={onAnswer} />}

          {flow.length > 0 && (
            <div data-tour="flow" className="flex flex-wrap gap-2">
              {flow.map((action) => (
                <button
                  key={action.index}
                  type="button"
                  onClick={() => run(action)}
                  className="min-h-11 flex-1 rounded bg-[#c8302c] px-3 font-semibold text-white hover:bg-[#e03a35]"
                >
                  {labelOf(action)}
                </button>
              ))}
            </div>
          )}

          {selectedCard ? (
            <CardPage card={selectedCard} info={selectedInfo} />
          ) : (
            view.actor === me && !view.prompt && cardActions.length > 0 && <p className="text-sm text-[#f3ead8]/70">{t("action.pickCard")}</p>
          )}
          {forSelected.length > 0 && (
            <section aria-label={t("action.forCard")}>
              <h3 className="mb-1 text-xs uppercase tracking-wide text-[#f2c14e]">{t("action.forCard")}</h3>
              <ul className="flex flex-col gap-1.5">
                {forSelected.map((action) => (
                  <li key={action.index}>
                    <button type="button" onClick={() => run(action)} className="min-h-11 w-full rounded border border-[#f2c14e]/60 px-3 py-1.5 text-left text-sm hover:bg-[#f2c14e]/15">
                      {labelOf(action)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <GameLog entries={view.log} />

          <div className="flex justify-end lg:mt-auto">
            {!view.ended && (
              <button
                type="button"
                onClick={() => (confirmingConcede ? onConcede() : setConfirmingConcede(true))}
                onBlur={() => setConfirmingConcede(false)}
                className={`min-h-11 rounded px-3 text-sm ${confirmingConcede ? "bg-red-800 text-white" : "text-[#f3ead8]/70 hover:text-white"}`}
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

const PHASES = ["setup", "refresh", "draw", "don", "main", "battle", "end", "finished"] as const;
const FINISH_REASONS = ["leaderDamage", "emptyDeck", "concession", "effectWin", "judgeDecision", "draw"] as const;

function phaseKey(phase: string): (typeof PHASES)[number] {
  return PHASES.find((each) => each === phase) ?? "setup";
}

function finishKey(reason: string): (typeof FINISH_REASONS)[number] | "other" {
  return FINISH_REASONS.find((each) => each === reason) ?? "other";
}

function EmptySlot({ size }: { size: CardSize }) {
  return <div aria-hidden="true" className={`${CARD_SIZES[size]} aspect-[5/7] shrink-0 rounded-md border border-dashed border-[#f3ead8]/15`} />;
}

function CardPage({ card, info }: { card: ProjectedCard; info: CardInfo | undefined }) {
  const { t } = useTranslation("onepiece");
  const stats = [
    card.cost !== null ? t("stat.cost", { n: card.cost }) : null,
    card.power !== null ? t("stat.power", { n: card.power }) : null,
    info?.counter !== undefined ? t("stat.counter", { n: info.counter }) : null,
    card.lifeValue !== null ? t("stat.life", { n: card.lifeValue }) : null,
  ].filter(Boolean);
  return (
    <div className="text-sm">
      <h2 className="font-display text-lg text-[#f2c14e]">{card.name ?? info?.name ?? t("card.unknown")}</h2>
      {info && (
        <p className="text-[#f3ead8]/80">
          {t(`cardType.${info.cardType}`)}
          {info.traits.length > 0 && ` · ${info.traits.join(" / ")}`}
        </p>
      )}
      {stats.length > 0 && <p className="text-[#f3ead8]/80">{stats.join(" · ")}</p>}
      {info?.text && <p className="mt-1 whitespace-pre-line">{info.text}</p>}
      {info?.trigger && <p className="mt-1 text-[#f2c14e]/90">{t("card.trigger", { text: info.trigger })}</p>}
      {info && !info.playable && <p className="mt-1 text-xs text-[#f3ead8]/60">{t("card.noRules")}</p>}
    </div>
  );
}

/**
 * The engine's question for this seat: buttons for a yes/no or one-of choice,
 * toggles for picking cards (within the engine's minimum and maximum), and an
 * ordering list for putting cards in order. The engine checks every answer.
 */
function PromptPanel({ prompt, byId, cards, onAnswer }: { prompt: PromptView; byId: Map<string, ProjectedCard>; cards: Record<string, CardInfo>; onAnswer: (answer: PromptAnswer) => void }) {
  const { t } = useTranslation("onepiece");
  const enabled = prompt.options.filter((option) => option.enabled !== false);
  const [picked, setPicked] = useState<string[]>([]);
  const [order, setOrder] = useState<string[]>(() => enabled.map((option) => option.id));
  const kind = prompt.choiceKind;
  const picking = kind === "selectCards" || kind === "selectTargets" || kind === "costPayment";

  const toggle = (id: string) =>
    setPicked((current) => (current.includes(id) ? current.filter((each) => each !== id) : prompt.maxSelections === 1 ? [id] : current.length < prompt.maxSelections ? [...current, id] : current));
  const move = (index: number, by: -1 | 1) =>
    setOrder((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item!);
      return next;
    });
  const optionCard = (targetId: string | undefined) => {
    const card = targetId ? byId.get(targetId) : undefined;
    return card ? <OnePieceCard card={card} info={card.cardId ? cards[card.cardId] : undefined} size="xs" /> : null;
  };

  let body: ReactNode;
  if (picking) {
    const canSubmit = picked.length >= prompt.minSelections && picked.length <= prompt.maxSelections;
    body = (
      <>
        <p className="text-xs text-[#f3ead8]/70">{t("prompt.pick", { min: prompt.minSelections, max: prompt.maxSelections })}</p>
        <ul className="flex max-h-[40vh] flex-col gap-1.5 overflow-y-auto">
          {prompt.options.map((option) => {
            const on = picked.includes(option.id);
            const disabled = option.enabled === false;
            return (
              <li key={option.id}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={on}
                  onClick={() => toggle(option.id)}
                  className={`flex min-h-11 w-full items-center gap-2 rounded border px-2 py-1 text-left text-sm ${on ? "border-[#f2c14e] bg-[#f2c14e]/20" : "border-[#f3ead8]/25"} disabled:opacity-40`}
                >
                  <span className="pointer-events-none">{optionCard(option.targetId)}</span>
                  <span>{option.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => onAnswer({ selectedIds: picked })}
          className="min-h-11 rounded bg-[#c8302c] px-3 font-semibold text-white hover:bg-[#e03a35] disabled:opacity-40"
        >
          {picked.length === 0 ? t("prompt.pass") : t("prompt.confirm", { n: picked.length })}
        </button>
      </>
    );
  } else if (kind === "orderCards") {
    const label = (id: string) => prompt.options.find((option) => option.id === id)?.label ?? id;
    body = (
      <>
        <p className="text-xs text-[#f3ead8]/70">{t("prompt.order")}</p>
        <ol className="flex flex-col gap-1.5">
          {order.map((id, index) => (
            <li key={id} className="flex items-center gap-2 rounded border border-[#f3ead8]/25 px-2 py-1 text-sm">
              <span className="w-5 tabular-nums text-[#f2c14e]">{index + 1}</span>
              <span className="flex-1">{label(id)}</span>
              <button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t("prompt.up", { name: label(id) })} className="min-h-11 min-w-11 disabled:opacity-30">↑</button>
              <button type="button" disabled={index === order.length - 1} onClick={() => move(index, 1)} aria-label={t("prompt.down", { name: label(id) })} className="min-h-11 min-w-11 disabled:opacity-30">↓</button>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => onAnswer({ selectedIds: order })} className="min-h-11 rounded bg-[#c8302c] px-3 font-semibold text-white hover:bg-[#e03a35]">
          {t("prompt.confirmOrder")}
        </button>
      </>
    );
  } else {
    body = (
      <div className="flex flex-wrap gap-2">
        {enabled.map((option) => (
          <button key={option.id} type="button" onClick={() => onAnswer({ optionId: option.id })} className="min-h-11 flex-1 rounded bg-[#c8302c] px-3 font-semibold text-white hover:bg-[#e03a35]">
            {option.label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <section aria-label={t("prompt.title")} data-tour="prompt" data-explain="prompt" className="flex flex-col gap-2 rounded-lg border border-[#f2c14e] bg-[#13263b] p-3">
      <h2 className="font-display text-base text-[#f2c14e]">{prompt.label}</h2>
      {prompt.details && <p className="text-sm text-[#f3ead8]/85">{prompt.details}</p>}
      {body}
    </section>
  );
}

function GameLog({ entries }: { entries: LogEntry[] }) {
  const { t } = useTranslation("onepiece");
  if (entries.length === 0) return null;
  return (
    <details data-explain="log" className="text-xs text-[#f3ead8]/75" open>
      <summary className="min-h-11 cursor-pointer py-2 uppercase tracking-wide text-[#f2c14e]">{t("log.title")}</summary>
      <ol className="flex max-h-48 flex-col-reverse gap-1 overflow-y-auto">
        {[...entries].reverse().map((entry) => (
          <li key={entry.id}>{entry.message}</li>
        ))}
      </ol>
    </details>
  );
}

function Side({
  label,
  player,
  name,
  active,
  deciding,
  slot,
  mine = false,
}: {
  label: string;
  player: PlayerView;
  name: string;
  active: boolean;
  deciding: boolean;
  slot: (card: ProjectedCard | null, size?: CardSize, key?: string) => ReactNode;
  mine?: boolean;
}) {
  const { t } = useTranslation("onepiece");
  const counts = (
    <div data-testid={`hud-${player.seat}`} data-tour={mine ? "hud-you" : undefined} className="flex min-w-[150px] flex-col gap-0.5 text-sm">
      <span className="font-display text-base text-[#f3ead8]">
        {name}
        {deciding && <span className="ml-2 text-xs text-[#f3ead8]/70">{t("hud.deciding")}</span>}
      </span>
      <span data-explain="life" className="text-2xl font-bold tabular-nums text-[#f2c14e]" aria-label={t("hud.lifeLabel", { n: player.lifeCount })}>
        {player.lifeCount}
        <span aria-hidden="true" className="ml-1 text-sm font-normal text-[#f3ead8]/70">{t("hud.life")}</span>
      </span>
      <span data-explain="don" className="text-xs text-[#f3ead8]/85">{t("hud.don", { active: player.activeDon, rested: player.restedDon, deck: player.donDeckCount })}</span>
      <span data-explain="deck" className="text-xs text-[#f3ead8]/70">{t("hud.counts", { hand: player.handCount, deck: player.deckCount, trash: player.trash.length })}</span>
    </div>
  );
  return (
    <section
      aria-label={label}
      data-tour={mine ? "side-you" : "side-them"}
      className={`flex flex-wrap items-center gap-3 overflow-x-auto rounded-xl border bg-[#0d1b2a]/80 px-3 py-2 ${active ? "border-[#f2c14e]/70" : "border-[#f3ead8]/15"} ${mine ? "" : "flex-row"}`}
    >
      {counts}
      <div data-explain="leader" className="flex flex-col items-center gap-1">
        <span className="text-[10px] uppercase tracking-wide text-[#f3ead8]/50">{t("zone.leader")}</span>
        {slot(player.leader, "md", `${player.seat}-leader`)}
      </div>
      <div data-explain="characters" className="flex flex-col gap-1">
        <span className="text-[10px] uppercase tracking-wide text-[#f3ead8]/50">{t("zone.characters")}</span>
        <div className="flex items-center gap-1 sm:gap-1.5">{player.characters.map((card, i) => slot(card, "md", card?.instanceId ?? `${player.seat}-c${i}`))}</div>
      </div>
      <div data-explain="stage" className="flex flex-col items-center gap-1">
        <span className="text-[10px] uppercase tracking-wide text-[#f3ead8]/50">{t("zone.stage")}</span>
        {slot(player.stage, "sm", `${player.seat}-stage`)}
      </div>
      {player.trash.length > 0 && (
        <div data-explain="trash" className="flex flex-col items-center gap-1">
          <span className="text-[10px] uppercase tracking-wide text-[#f3ead8]/50">{t("zone.trash")}</span>
          {slot(player.trash[player.trash.length - 1]!, "sm", `${player.seat}-trash`)}
        </div>
      )}
    </section>
  );
}
