import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, CardView, DecisionRequest, EngineEvent, Intent, PermanentView, PlayerView, Seat, SeatView } from "../engine/types";
import { canActInBreeding, canActInMain, handCardActions, memoryFor, permanentActions, type TableAction } from "./actions";
import { CardFace } from "./CardFace";
import { SeatPrompt } from "./Prompts";

interface DigimonTableProps {
  view: SeatView;
  seat: Seat;
  decision: DecisionRequest | undefined;
  cards: Record<string, CardInfo>;
  names: [string, string];
  log: EngineEvent[];
  rejection: { reason: string } | null;
  onDismissRejection: () => void;
  submit: (intent: Intent) => void;
  onLeave: () => void;
  onPlayAgain: () => void;
  onNewSetup: () => void;
}

type Selection = { kind: "hand"; card: CardView } | { kind: "permanent"; permanent: PermanentView } | null;

const pill = "rounded border border-[#1f6b45] px-2 py-0.5 text-xs text-[#b8e8cc]";

export function DigimonTable(props: DigimonTableProps) {
  const { view, seat, decision, cards, names, submit } = props;
  const { t } = useTranslation("digimon");
  const [selection, setSelection] = useState<Selection>(null);
  const [inspect, setInspect] = useState<string | null>(null);
  const stalled = useEngineStall(view);
  const opponent = (seat === 0 ? 1 : 0) as Seat;
  const me = view.players[seat]!;
  const them = view.players[opponent]!;
  const nameOf = (cardId?: string) => (cardId ? (cards[cardId]?.name ?? cardId) : "?");

  const act = (intent: Intent) => {
    setSelection(null);
    submit(intent);
  };

  const selectionActions: TableAction[] =
    selection?.kind === "hand"
      ? handCardActions(view, seat, selection.card, nameOf)
      : selection?.kind === "permanent"
        ? permanentActions(view, seat, selection.permanent, nameOf)
        : [];

  const memory = memoryFor(view, seat);
  const status = view.gameOver ? "" : view.turnSeat === seat ? t("table.yourTurn") : t("table.theirTurn", { name: names[view.turnSeat] });

  const inspectInfo = inspect ? cards[inspect] : undefined;

  return (
    <div
      data-testid="digimon-table"
      data-seat={seat}
      data-input-seat={view.inputSeat ?? ""}
      data-engine-busy={(view.engineBusy ?? []).join(",")}
      data-phase={view.phase}
      data-decision={decision ? `${decision.kind}:${decision.seat}` : (view.pendingDecision ? `state:${view.pendingDecision.kind}:${view.pendingDecision.seat}` : "")}
      data-combat={view.combatWindow ? `${view.combatWindow.kind}:${view.combatWindow.seat}` : ""}
      className="flex min-h-[calc(100vh-56px)] flex-col gap-3 bg-[#05080a] px-3 py-3 text-[#d9ffe9] sm:px-5"
    >
      <PlayerRow player={them} name={names[opponent]} cards={cards} view={view} seat={seat} onInspect={setInspect} onSelect={() => undefined} selection={selection} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#1f3a2c] bg-[#08140e] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={pill}>{t("table.turn", { turn: view.turnCount })}</span>
          <span className={pill}>{t(`table.phases.${view.phase}`)}</span>
          <span className="font-semibold">{status}</span>
        </div>
        <MemoryGauge memory={memory} label={t("table.memory")} />
        <div className="flex flex-wrap gap-2">
          {canActInBreeding(view, seat) && !me.breeding && me.eggDeckCount > 0 && (
            <button type="button" className="min-h-10 rounded bg-[#39ff88] px-3 text-sm font-bold text-[#05080a]" onClick={() => act({ type: "hatchEgg" })}>
              {t("table.hatch")}
            </button>
          )}
          {canActInBreeding(view, seat) && (
            <button type="button" className="min-h-10 rounded border border-[#39ff88] px-3 text-sm" onClick={() => act({ type: "endPhase" })}>
              {t("table.skipBreeding")}
            </button>
          )}
          {canActInMain(view, seat) && (
            <button type="button" className="min-h-10 rounded bg-[#39ff88] px-3 text-sm font-bold text-[#05080a]" onClick={() => act({ type: "endPhase" })}>
              {t("table.endTurn")}
            </button>
          )}
        </div>
      </div>

      <PlayerRow
        player={me}
        name={names[seat]}
        cards={cards}
        view={view}
        seat={seat}
        onInspect={setInspect}
        onSelect={(permanent) => setSelection(permanent ? { kind: "permanent", permanent } : null)}
        selection={selection}
      />

      <section aria-label={t("table.hand")} className="flex gap-2 overflow-x-auto pb-1">
        {(me.hand ?? []).map((card) => {
          const selected = selection?.kind === "hand" && selection.card.instanceId === card.instanceId;
          const usable = handCardActions(view, seat, card, nameOf).length > 0;
          return (
            <button
              key={card.instanceId}
              type="button"
              onClick={() => {
                setInspect(card.cardId ?? null);
                setSelection(selected ? null : { kind: "hand", card });
              }}
              className={`rounded transition-transform ${selected ? "-translate-y-2" : ""} ${usable ? "" : "opacity-80"}`}
            >
              <CardFace info={cards[card.cardId ?? ""]} width={92} highlighted={selected || usable} />
            </button>
          );
        })}
      </section>

      {selectionActions.length > 0 && (
        <div role="menu" className="flex flex-wrap gap-2 rounded border border-[#39ff88] bg-[#06110c] p-2">
          {selectionActions.map((action) => (
            <button key={action.id} role="menuitem" type="button" className="min-h-10 rounded bg-[#39ff88]/15 px-3 text-sm hover:bg-[#39ff88]/30" onClick={() => act(action.intent)}>
              {actionText(t, action)}
            </button>
          ))}
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-4">
        <div className="pointer-events-auto w-full max-w-xl">
          {!view.gameOver && <SeatPrompt view={view} seat={seat} decision={decision} cards={cards} submit={submit} />}
        </div>
      </div>

      {stalled && (
        <div role="alert" className="rounded border border-[#f2c230] bg-[#1d1806] px-3 py-2 text-sm text-[#ffe9a6]">
          {t("table.stalled")}
        </div>
      )}

      {props.rejection && (
        <div role="alert" className="fixed right-4 top-16 z-30 flex items-center gap-3 rounded border border-[#e5483d] bg-[#1a0c0c] px-3 py-2 text-sm">
          {t("table.rejected", { reason: props.rejection.reason })}
          <button type="button" className="underline" onClick={props.onDismissRejection}>{t("table.dismiss")}</button>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-[1fr_320px]">
        <CardDetail info={inspectInfo} onClose={() => setInspect(null)} />
        <EventLog log={props.log} label={t("table.log")} />
      </div>

      <div className="flex gap-2">
        {!view.gameOver && (
          <button type="button" className="min-h-10 rounded border border-[#e5483d] px-3 text-sm text-[#ffb3ad]" onClick={() => submit({ type: "surrender" })}>
            {t("table.surrender")}
          </button>
        )}
        <button type="button" className="min-h-10 rounded border border-[#1f6b45] px-3 text-sm" onClick={props.onLeave}>{t("table.leave")}</button>
      </div>

      {view.gameOver && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <div role="dialog" aria-label={t("title")} className="w-full max-w-sm rounded-lg border border-[#39ff88] bg-[#06110c] p-6 text-center">
            <h2 className="mb-4 font-['JetBrains_Mono_Variable'] text-2xl text-[#39ff88]">
              {view.winnerSeat === seat ? t("result.youWin") : view.winnerSeat === opponent ? t("result.youLose") : ""}
            </h2>
            <div className="flex justify-center gap-2">
              <button type="button" className="min-h-11 rounded bg-[#39ff88] px-4 font-bold text-[#05080a]" onClick={props.onPlayAgain}>{t("result.playAgain")}</button>
              <button type="button" className="min-h-11 rounded border border-[#39ff88] px-4" onClick={props.onNewSetup}>{t("result.newSetup")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const STALL_MS = 15_000;

/**
 * True when the engine has been resolving for a long time with nobody able to act.
 * The preview engine can occasionally wedge mid-effect; this tells the players
 * instead of leaving them waiting, and logs what it was busy with for a bug report.
 */
function useEngineStall(view: SeatView): boolean {
  const [stalled, setStalled] = useState(false);
  const busy = !view.gameOver && view.inputSeat === null && (view.engineBusy ?? []).length > 0;
  const key = `${view.turnCount}:${view.phase}:${view.memory}:${view.players.map((p) => `${p.handCount}/${p.trash.length}/${p.battleArea.length}`).join("|")}:${(view.engineBusy ?? []).join(",")}`;
  useEffect(() => {
    setStalled(false);
    if (!busy) return;
    const timer = setTimeout(() => {
      setStalled(true);
      console.warn("[digimon] engine stalled", { turn: view.turnCount, phase: view.phase, busy: view.engineBusy });
    }, STALL_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures the view fields that matter
  }, [busy, key]);
  return stalled;
}

function actionText(t: ReturnType<typeof useTranslation<"digimon">>["t"], action: TableAction): string {
  const label = action.label;
  switch (label.key) {
    case "play":
      return t("actions.play", { cost: label.cost });
    case "digivolve":
      return t("actions.digivolve", { cost: label.cost, onto: label.onto });
    case "attackPlayer":
      return t("actions.attackPlayer");
    case "attackDigimon":
      return t("actions.attackDigimon", { target: label.target });
    case "moveOut":
      return t("actions.moveOut");
    case "effect":
      return t("actions.effect", { description: label.description });
  }
}

function MemoryGauge({ memory, label }: { memory: number; label: string }) {
  const cells = Array.from({ length: 21 }, (_, i) => 10 - i);
  return (
    <div className="flex items-center gap-2" aria-label={`${label}: ${memory}`}>
      <span className="text-xs uppercase tracking-wider text-[#8fd1aa]">{label}</span>
      <div className="flex gap-[2px]">
        {cells.map((value) => (
          <span
            key={value}
            className={`flex h-6 w-5 items-center justify-center rounded-sm text-[10px] ${
              value === memory ? "bg-[#39ff88] font-bold text-[#05080a]" : value > 0 ? "bg-[#0f2a1c] text-[#4fbf80]" : value < 0 ? "bg-[#2a1214] text-[#bf6a64]" : "bg-[#1b1f22] text-[#aab]"
            }`}
          >
            {Math.abs(value)}
          </span>
        ))}
      </div>
    </div>
  );
}

function PlayerRow({
  player,
  name,
  cards,
  view,
  seat,
  onInspect,
  onSelect,
  selection,
}: {
  player: PlayerView;
  name: string;
  cards: Record<string, CardInfo>;
  view: SeatView;
  seat: Seat;
  onInspect: (cardId: string | null) => void;
  onSelect: (permanent: PermanentView | null) => void;
  selection: Selection;
}) {
  const { t } = useTranslation("digimon");
  const nameOf = (cardId?: string) => (cardId ? (cards[cardId]?.name ?? cardId) : "?");
  const isMine = player.seat === seat;
  const renderPermanent = (permanent: PermanentView) => {
    const selected = selection?.kind === "permanent" && selection.permanent.permanentId === permanent.permanentId;
    const usable = isMine && permanentActions(view, seat, permanent, nameOf).length > 0;
    return (
      <button
        key={permanent.permanentId}
        type="button"
        onClick={() => {
          onInspect(permanent.topCard.cardId ?? null);
          if (isMine) onSelect(selected ? null : permanent);
        }}
        className="flex flex-col items-center gap-1 rounded p-1"
        aria-pressed={selected}
      >
        <CardFace info={cards[permanent.topCard.cardId ?? ""]} suspended={permanent.isSuspended} width={78} highlighted={selected || usable} />
        <span className="text-[11px] text-[#b8e8cc]">
          {permanent.currentDP > 0 ? t("table.dp", { dp: permanent.currentDP }) : ""}
          {permanent.stack.length > 0 ? ` · ${t("table.stackSize", { count: permanent.stack.length })}` : ""}
        </span>
      </button>
    );
  };

  const counters = (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-semibold text-[#39ff88]">{name}</span>
      <span className={pill}>{t("table.security")} {player.securityCount}</span>
      <span className={pill}>{t("table.deck")} {player.deckCount}</span>
      <span className={pill}>{t("table.eggs")} {player.eggDeckCount}</span>
      <span className={pill}>{t("table.hand")} {player.handCount}</span>
      <span className={pill}>{t("table.trash")} {player.trash.length}</span>
    </div>
  );

  return (
    <section aria-label={name} className="flex flex-col gap-2">
      {counters}
      <div className="flex gap-3">
        <div className="flex w-[96px] shrink-0 flex-col items-center gap-1 rounded border border-dashed border-[#1f3a2c] p-1" aria-label={t("table.breeding")}>
          <span className="text-[10px] uppercase tracking-wider text-[#8fd1aa]">{t("table.breeding")}</span>
          {player.breeding ? renderPermanent(player.breeding) : <span className="py-6 text-[11px] text-[#4f7a63]">{t("table.empty")}</span>}
        </div>
        <div className="flex min-h-[132px] flex-1 flex-wrap items-center gap-2 rounded border border-[#1f3a2c] p-1" aria-label={t("table.battleArea")}>
          {player.battleArea.map(renderPermanent)}
        </div>
      </div>
    </section>
  );
}

function CardDetail({ info, onClose }: { info: CardInfo | undefined; onClose: () => void }) {
  const { t } = useTranslation("digimon");
  if (!info) return <div />;
  return (
    <aside className="flex gap-3 rounded border border-[#1f3a2c] bg-[#08140e] p-3 text-sm">
      <CardFace info={info} width={120} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold text-[#39ff88]">{info.name}</h3>
          <button type="button" className="text-xs underline" onClick={onClose}>{t("table.close")}</button>
        </div>
        <p className="mb-1 text-xs text-[#8fd1aa]">
          {[info.cardId, info.level ? `Lv.${info.level}` : null, info.colors.join("/"), info.dp ? `${info.dp} DP` : null, info.playCost !== null ? `${info.playCost}` : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {[info.effectText, info.inheritedEffectText, info.securityEffectText].filter(Boolean).map((text) => (
          <p key={text} className="mb-1 whitespace-pre-line text-[13px] leading-snug">{text}</p>
        ))}
      </div>
    </aside>
  );
}

function EventLog({ log, label }: { log: EngineEvent[]; label: string }) {
  return (
    <section aria-label={label} className="max-h-48 overflow-y-auto rounded border border-[#1f3a2c] bg-[#08140e] p-2 font-['JetBrains_Mono_Variable'] text-[11px] text-[#8fd1aa]">
      {log.slice(-30).map((event, i) => (
        <div key={i}>{describeEvent(event)}</div>
      ))}
    </section>
  );
}

function describeEvent(event: EngineEvent): string {
  const message = typeof event.message === "string" ? event.message : typeof event.text === "string" ? event.text : "";
  return message ? `${event.kind}: ${message}` : event.kind;
}
