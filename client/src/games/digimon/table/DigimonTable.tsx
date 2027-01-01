import { AnimatePresence, motion } from "framer-motion";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { usePresenceStore } from "../../../hooks/useMemberPresence";
import { recordDigimonMatch } from "../../../services/members/matchHistory";
import type { CardInfo, DecisionRequest, EngineEvent, Intent, PermanentView, Seat, SeatView } from "../engine/types";
import { canActInBreeding, canActInMain, handCardActions, memoryFor, permanentActions, type TableAction } from "./actions";
import { CardFace } from "./CardFace";
import { eventCues } from "./eventCues";
import { eventLine, type LogLine } from "./eventText";
import { SeatPrompt } from "./Prompts";
import { useImmersiveMatch } from "../../shared/hud/hudStore";
import { TurnTrack } from "../../shared/hud/TurnTrack";
import { EdgeDrawer, GameHudMenu, HudDock, TuckedHand } from "../../shared/hud/MatchHud";
import { MatchEffects } from "../../shared/hud/MatchEffects";
import { MatchScene } from "../../shared/table/MatchScene";
import { ActionDock, primaryButton, quietButton } from "../../shared/table/tableKit";
import { useHubTableLayout } from "../../shared/useHubTableLayout";
import { MemoryBar, MemoryGauge, MemorySpine, PlayerArea, type Selection, TrashViewer } from "./Zones";

const SPINE_PHASES = ["Active", "Draw", "Breeding", "Main"] as const;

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
  /** Absent for an online guest: only the host can restart. */
  onPlayAgain?: () => void;
  onNewSetup: () => void;
  /** When set, the finished match is written to the member's history under this id (once). */
  historyMatchId?: string;
  /** JSON of the match's seed, seats and intents, for replaying a stall. */
  matchLog: () => Promise<string>;
  /** Extra controls for the table menu (e.g. reporting a card). */
  menu?: ReactNode;
}

const primary = "min-h-11 rounded bg-[var(--d-39ff88,#39ff88)] px-4 text-sm font-bold text-[var(--d-on,#05080a)] hover:bg-[var(--d-7dffb4,#7dffb4)]";
const secondary = "min-h-11 rounded border border-[var(--d-39ff88,#39ff88)] px-4 text-sm text-[var(--d-d9ffe9,#d9ffe9)] hover:bg-[var(--d-39ff88,#39ff88)]/10";

function useStackWidth(): number {
  const [size, setSize] = useState(() => (typeof window === "undefined" ? [1280, 720] : [window.innerWidth, window.innerHeight]));
  useEffect(() => {
    const onResize = () => setSize([window.innerWidth, window.innerHeight]);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const [width, height] = size as [number, number];
  return width < 640 ? 58 : width < 1024 || height < 800 ? 70 : width < 1280 || height < 850 ? 82 : 96;
}

export function DigimonTable(props: DigimonTableProps) {
  const { view, seat, decision, cards, names, submit } = props;
  const { t } = useTranslation("digimon");
  const setInDigimonMatch = usePresenceStore((state) => state.setInDigimonMatch);
  // Presence shows "In a Digimon match" while this table is up and the game runs.
  useEffect(() => {
    setInDigimonMatch(!view.gameOver);
    return () => setInDigimonMatch(false);
  }, [view.gameOver, setInDigimonMatch]);
  const opponentSeat: Seat = seat === 0 ? 1 : 0;
  useEffect(() => {
    if (!view.gameOver || !props.historyMatchId) return;
    recordDigimonMatch({
      room: props.historyMatchId,
      format: "Digimon",
      opponents: [names[opponentSeat]],
      outcome: view.winnerSeat === seat ? "won" : view.winnerSeat === opponentSeat ? "lost" : "draw",
      startedAt: null,
    });
  }, [view.gameOver, view.winnerSeat, props.historyMatchId, names, seat, opponentSeat]);
  const [selection, setSelection] = useState<Selection>(null);
  const [inspect, setInspect] = useState<string | null>(null);
  const [trashSeat, setTrashSeat] = useState<Seat | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  useImmersiveMatch();
  const stalled = useEngineStall(view);
  const [logCopied, setLogCopied] = useState(false);
  const stackWidth = useStackWidth();
  const { arcana, toggle: toggleLayout } = useHubTableLayout();
  const opponent = (seat === 0 ? 1 : 0) as Seat;
  const me = view.players[seat]!;
  const them = view.players[opponent]!;
  const nameOf = (cardId?: string) => (cardId ? (cards[cardId]?.name ?? cardId) : "?");

  // Names of Digimon seen this match, so the log can name ones already deleted.
  const permanentCards = useRef(new Map<string, string>());
  for (const player of view.players) {
    for (const permanent of [...player.battleArea, ...(player.breeding ? [player.breeding] : [])]) {
      if (permanent.topCard.cardId) permanentCards.current.set(permanent.permanentId, permanent.topCard.cardId);
    }
  }

  const act = (intent: Intent) => {
    setSelection(null);
    submit(intent);
  };

  // Drop a selection once the thing selected is gone or the seat can no longer act.
  useEffect(() => {
    if (!selection) return;
    const stillThere =
      selection.kind === "hand"
        ? (me.hand ?? []).some((card) => card.instanceId === selection.card.instanceId)
        : [...me.battleArea, ...(me.breeding ? [me.breeding] : [])].some((p) => p.permanentId === selection.permanent.permanentId);
    if (!stillThere) setSelection(null);
  }, [view, selection, me]);

  const selectionActions: TableAction[] =
    selection?.kind === "hand"
      ? handCardActions(view, seat, selection.card, nameOf)
      : selection?.kind === "permanent"
        ? permanentActions(view, seat, latest(view, selection.permanent), nameOf)
        : [];

  const memory = memoryFor(view, seat);
  const yourTurn = view.turnSeat === seat;
  const status = view.gameOver ? "" : yourTurn ? t("table.yourTurn") : t("table.theirTurn", { name: names[view.turnSeat] });
  const waitingOnOther = !view.gameOver && view.inputSeat !== null && view.inputSeat !== seat;

  const cues = useMemo(() => eventCues(props.log), [props.log]);
  const logLines = useMemo(
    () =>
      props.log
        .map((event) => eventLine(event, (id) => nameOf(id), (s) => names[s as Seat] ?? "?", (id) => nameOf(permanentCards.current.get(id))))
        .filter((line): line is LogLine => line !== null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- names resolve against the latest card details
    [props.log, cards, names],
  );

  const inspectInfo = inspect ? cards[inspect] : undefined;

  const attrs = {
    "data-seat": seat,
    "data-input-seat": view.inputSeat ?? "",
    "data-engine-busy": (view.engineBusy ?? []).join(","),
    "data-phase": view.phase,
    "data-decision": decision ? `${decision.kind}:${decision.seat}` : view.pendingDecision ? `state:${view.pendingDecision.kind}:${view.pendingDecision.seat}` : "",
    "data-combat": view.combatWindow ? `${view.combatWindow.kind}:${view.combatWindow.seat}` : "",
  };
  const prompt = (
          <AnimatePresence>
            {!view.gameOver && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="mx-auto w-full max-w-xl">
                <SeatPrompt view={view} seat={seat} decision={decision} cards={cards} submit={submit} />
              </motion.div>
            )}
          </AnimatePresence>
  );
  const handCards = (
            <div className="flex min-w-min justify-center">
              <AnimatePresence initial={false}>
                {(me.hand ?? []).map((card, index) => {
                  const selected = selection?.kind === "hand" && selection.card.instanceId === card.instanceId;
                  const usable = handCardActions(view, seat, card, nameOf).length > 0;
                  return (
                    <motion.button
                      key={card.instanceId}
                      layout
                      type="button"
                      initial={{ opacity: 0, y: 40 }}
                      animate={{ opacity: 1, y: selected ? -18 : 0 }}
                      exit={{ opacity: 0, y: -40 }}
                      whileHover={{ y: selected ? -18 : -10 }}
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                      style={{ marginLeft: index === 0 ? 0 : -Math.round(stackWidth * 0.28), zIndex: selected ? 50 : index }}
                      onClick={() => {
                        if (card.cardId) setInspect(card.cardId);
                        setSelection(selected ? null : { kind: "hand", card });
                      }}
                      className={`relative shrink-0 rounded ${usable ? "" : "brightness-75"}`}
                      aria-pressed={selected}
                      aria-label={nameOf(card.cardId)}
                    >
                      <CardFace info={cards[card.cardId ?? ""]} width={stackWidth + 18} highlighted={selected || usable} />
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </div>
  );
  const stallNotice = stalled && (
            <div role="alert" className="rounded border border-[#f2c230] bg-[#1d1806] px-3 py-2 text-sm text-[#ffe9a6]">
              {t("table.stalled")}{" "}
              <button
                type="button"
                className="underline"
                onClick={() => void props.matchLog().then((log) => navigator.clipboard.writeText(log)).then(() => setLogCopied(true), () => setLogCopied(false))}
              >
                {logCopied ? t("table.matchLogCopied") : t("table.copyMatchLog")}
              </button>
            </div>
          );
  const move = me.breeding
    ? permanentActions(view, seat, me.breeding, nameOf).find((action) => action.label.key === "moveOut")
    : undefined;
  const canHatch = canActInBreeding(view, seat) && !me.breeding && me.eggDeckCount > 0;

  // "Arcana": the blue playmat. Every pile lies where it does on the paper mat, the
  // memory line runs between the players, and what you can do now is always in view.
  const playmat = (
    <>
      <div className="flex flex-1 flex-col gap-1 pr-7 pt-12 lg:pr-9">
          <PlayerArea
            player={them}
            name={names[opponent]}
            isTurn={view.turnSeat === opponent}
            view={view}
            seat={seat}
            cards={cards}
            selection={selection}
            onSelect={() => undefined}
            onInspect={setInspect}
            onOpenTrash={() => setTrashSeat(opponent)}
            flipped
            stackWidth={stackWidth}
            variant="classic"
            
          />
        <div className="flex flex-col gap-1.5 max-lg:mr-3 lg:flex-row lg:items-center lg:gap-4">
          <p className="flex shrink-0 flex-wrap items-center justify-center gap-2 text-sm">
            <span>{t("table.turn", { turn: view.turnCount })}</span>
            <TurnTrack phases={SPINE_PHASES} current={view.phase} label={(phase) => t(`table.phases.${phase as SeatView["phase"]}`)} />
            {!view.gameOver && <strong role="status" className="rounded-full bg-(--m-chip) px-3 py-1 text-(--m-chip-ink)">{waitingOnOther ? t("table.waiting", { name: names[view.inputSeat as Seat] }) : status}</strong>}
          </p>
          <MemoryBar memory={memory} label={t("table.memory")} />
        </div>
          <PlayerArea
            player={me}
            name={names[seat]}
            isTurn={yourTurn}
            view={view}
            seat={seat}
            cards={cards}
            selection={selection}
            onSelect={(permanent) => setSelection(permanent ? { kind: "permanent", permanent } : null)}
            onInspect={setInspect}
            onOpenTrash={() => setTrashSeat(seat)}
            stackWidth={stackWidth}
            variant="classic"
            
          />
      </div>
      <section aria-label={t("table.hand")} className="overflow-x-auto px-1 pt-5 lg:sticky lg:-bottom-6 lg:z-20 lg:-mb-6 lg:mr-[18rem]">{handCards}</section>
      {stallNotice}
      <ActionDock
        sheet={selectionActions.length > 0 && (
          <div role="menu" className="flex flex-col gap-2">
            {selectionActions.map((action, i) => (
              <button key={action.id} role="menuitem" type="button" onClick={() => act(action.intent)} className={`${i === 0 ? primaryButton : quietButton} text-left`}>{actionText(t, action)}</button>
            ))}
          </div>
        )}
      >
        <div className="basis-full empty:hidden">{prompt}</div>
        {move && <button type="button" className={`${primaryButton} flex-1`} onClick={() => act(move.intent)}>{actionText(t, move)}</button>}
        {canHatch && <button type="button" className={`${primaryButton} flex-1`} onClick={() => act({ type: "hatchEgg" })}>{t("table.hatch")}</button>}
        {canActInBreeding(view, seat) && <button type="button" className={`${quietButton} flex-1`} onClick={() => act({ type: "endPhase" })}>{t("table.skipBreeding")}</button>}
        {canActInMain(view, seat) && <button type="button" className={`${selectionActions.length > 0 ? quietButton : primaryButton} flex-1`} onClick={() => act({ type: "endPhase" })}>{t("table.endTurn")}</button>}
      </ActionDock>
    </>
  );

  // The original full-screen table: a dark grid with the memory spine at its side.
  const spine = (
      <div className="grid gap-2 pb-16 pl-2 pr-9 pt-2 sm:pl-3">
        {/* The two sides split the screen evenly. */}
        <div className="flex min-h-[calc(100dvh-4.5rem)] min-w-0 flex-col gap-3">
          <div className="flex flex-1 gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-3">
          <PlayerArea
            player={them}
            name={names[opponent]}
            isTurn={view.turnSeat === opponent}
            view={view}
            seat={seat}
            cards={cards}
            selection={selection}
            onSelect={() => undefined}
            onInspect={setInspect}
            onOpenTrash={() => setTrashSeat(opponent)}
            flipped
            stackWidth={stackWidth}
            variant="arcana"
            showStats={statsOpen}
          />
          <PlayerArea
            player={me}
            name={names[seat]}
            isTurn={yourTurn}
            view={view}
            seat={seat}
            cards={cards}
            selection={selection}
            onSelect={(permanent) => setSelection(permanent ? { kind: "permanent", permanent } : null)}
            onInspect={setInspect}
            onOpenTrash={() => setTrashSeat(seat)}
            stackWidth={stackWidth}
            variant="arcana"
            showStats={statsOpen}
          />
            </div>
            {/* Same padding top and bottom, so the spine's 0 lines up with the line between the two boards. */}
            <div className="py-12 max-lg:hidden">
              <MemorySpine memory={memory} label={t("table.memory")} />
            </div>
          </div>

          <AnimatePresence>
            {selectionActions.length > 0 && (
              <motion.div
                role="menu"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className="flex flex-wrap gap-2 rounded-lg border border-[var(--d-39ff88,#39ff88)] bg-[var(--d-06110c,#06110c)] p-2 shadow-[0_0_20px_rgba(57,255,136,0.2)]"
              >
                {selectionActions.map((action) => (
                  <button key={action.id} role="menuitem" type="button" className="min-h-11 rounded bg-[var(--d-39ff88,#39ff88)]/15 px-3 text-sm hover:bg-[var(--d-39ff88,#39ff88)]/30" onClick={() => act(action.intent)}>
                    {actionText(t, action)}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {/* In the page flow right above the hand, so it never covers the hand. */}
          {prompt}

          <TuckedHand label={t("table.hand")} open={selection?.kind === "hand"}>{handCards}</TuckedHand>

          {stallNotice}
        </div>
      </div>
  );

  const overlays = (
    <>
      <HudDock
        label={t("table.controls")}
        attention={canActInBreeding(view, seat) || canActInMain(view, seat)}
        summary={
          <span className="font-['JetBrains_Mono_Variable']">
            {t("table.turn", { turn: view.turnCount })} · {t(`table.phases.${view.phase}`)} · {t("table.memory")} {memory}
          </span>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-['JetBrains_Mono_Variable'] text-xs text-[var(--d-8fd1aa,#8fd1aa)]">{t("table.turn", { turn: view.turnCount })}</span>
              {(SPINE_PHASES as readonly string[]).includes(view.phase) ? (
                <span className="flex gap-1" aria-label={t(`table.phases.${view.phase}`)}>
                  {SPINE_PHASES.map((phase) => (
                    <span
                      key={phase}
                      aria-hidden="true"
                      className={`rounded border px-2 py-0.5 font-['JetBrains_Mono_Variable'] text-[10px] uppercase tracking-wider ${
                        phase === view.phase ? "border-[var(--d-39ff88,#39ff88)] text-[var(--d-39ff88,#39ff88)]" : "border-[var(--d-1f3a2c,#1f3a2c)] text-[var(--d-4f7a63,#4f7a63)]"
                      }`}
                    >
                      {t(`table.phases.${phase}`)}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="rounded border border-[var(--d-1f6b45,#1f6b45)] px-2 py-0.5 font-['JetBrains_Mono_Variable'] text-xs uppercase tracking-wider text-[var(--d-39ff88,#39ff88)]">
                  {t(`table.phases.${view.phase}`)}
                </span>
              )}
              <AnimatePresence mode="wait">
                <motion.span key={status} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="font-semibold">
                  {status}
                </motion.span>
              </AnimatePresence>
              {waitingOnOther && <span className="text-xs text-[var(--d-8fd1aa,#8fd1aa)]">{t("table.waiting", { name: names[view.inputSeat as Seat] })}</span>}
            </div>
          {!arcana && (
            <div className="overflow-x-auto lg:hidden">
              <MemoryGauge memory={memory} label={t("table.memory")} />
            </div>
          )}
            <div className="flex flex-wrap gap-2">
              {move && <button type="button" className={primary} onClick={() => act(move.intent)}>{actionText(t, move)}</button>}
              {canActInBreeding(view, seat) && !me.breeding && me.eggDeckCount > 0 && (
                <button type="button" className={primary} onClick={() => act({ type: "hatchEgg" })}>{t("table.hatch")}</button>
              )}
              {canActInBreeding(view, seat) && (
                <button type="button" className={secondary} onClick={() => act({ type: "endPhase" })}>{t("table.skipBreeding")}</button>
              )}
              {canActInMain(view, seat) && (
                <button type="button" className={primary} onClick={() => act({ type: "endPhase" })}>{t("table.endTurn")}</button>
              )}
            </div>
        </div>
      </HudDock>

      <GameHudMenu
        options={
          <>
            {!arcana && (
              <button type="button" aria-pressed={statsOpen} onClick={() => setStatsOpen((open) => !open)}>
                {t("table.playerInfo")}
              </button>
            )}
            <button type="button" aria-pressed={arcana} onClick={toggleLayout}>
              {arcana ? t("table.layoutClassic") : t("table.layoutArcana")}
            </button>
            {props.menu}
          </>
        }
        onConcede={view.gameOver ? undefined : () => submit({ type: "surrender" })}
        onMainMenu={props.onLeave}
      />

      <MatchEffects moment={view} cues={cues} seat={String(seat)} names={{ 0: names[0], 1: names[1] }} turnSeat={String(view.turnSeat)} winner={view.gameOver && view.winnerSeat >= 0 ? String(view.winnerSeat) : null} />
      <EdgeDrawer label={t("table.log")} closeLabel={t("table.close")}>
        <GameLog lines={logLines} label={t("table.log")} seat={seat} />
      </EdgeDrawer>

      {inspectInfo && !sheetOpen && (
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="fixed left-16 top-3 z-30 max-w-[50vw] truncate rounded-full border border-[var(--d-39ff88,#39ff88)] bg-[var(--d-06110c,#06110c)]/95 px-3 py-1.5 text-xs text-[var(--d-d9ffe9,#d9ffe9)]"
        >
          ⓘ {inspectInfo.name}
        </button>
      )}

      {inspectInfo && sheetOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 lg:inset-x-auto lg:bottom-3 lg:left-3 lg:w-[28rem]">
          <div className="border-t border-[var(--d-39ff88,#39ff88)] bg-[var(--d-06110c,#06110c)]/97 p-3 pb-[calc(env(safe-area-inset-bottom)+12px)] lg:rounded-lg lg:border">
            <div className="mb-1 flex justify-end">
              <button type="button" className="min-h-9 px-2 text-xs underline" onClick={() => setSheetOpen(false)}>{t("table.close")}</button>
            </div>
            <CardDetail info={inspectInfo} compact />
          </div>
        </div>
      )}

      {props.rejection && (
        <div role="alert" className="fixed right-4 top-16 z-50 flex items-center gap-3 rounded border border-[#e5483d] bg-[var(--d-1a0c0c,#1a0c0c)] px-3 py-2 text-sm">
          {t("table.rejected", { reason: props.rejection.reason })}
          <button type="button" className="underline" onClick={props.onDismissRejection}>{t("table.dismiss")}</button>
        </div>
      )}

      {trashSeat !== null && (
        <TrashViewer
          title={`${names[trashSeat]} · ${t("table.trash")}`}
          cards={view.players[trashSeat]!.trash}
          info={cards}
          onClose={() => setTrashSeat(null)}
          onInspect={setInspect}
        />
      )}

      <AnimatePresence>
        {view.gameOver && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              role="dialog"
              aria-label={t("title")}
              className="w-full max-w-sm rounded-lg border border-[var(--d-39ff88,#39ff88)] bg-[var(--d-06110c,#06110c)] p-6 text-center shadow-[0_0_40px_rgba(57,255,136,0.35)]"
            >
              <h2 className="mb-4 font-['JetBrains_Mono_Variable'] text-2xl text-[var(--d-39ff88,#39ff88)]">
                {view.winnerSeat === seat ? t("result.youWin") : view.winnerSeat === opponent ? t("result.youLose") : ""}
              </h2>
              <div className="flex justify-center gap-2">
                {props.onPlayAgain && <button type="button" className={primary} onClick={props.onPlayAgain}>{t("result.playAgain")}</button>}
                <button type="button" className={secondary} onClick={props.onNewSetup}>{t("result.newSetup")}</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );

  return arcana ? (
    <MatchScene scene="digimon" testId="digimon-table" attrs={attrs}>
      {playmat}
      {overlays}
    </MatchScene>
  ) : (
    <div
      data-testid="digimon-table"
      {...attrs}
      className="relative flex-1 bg-[#05080a] bg-[linear-gradient(rgba(57,255,136,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(57,255,136,0.035)_1px,transparent_1px)] bg-[size:28px_28px] text-[#d9ffe9]"
    >
      {spine}
      {overlays}
    </div>
  );
}

/** The current state of a selected permanent (the selection holds an older copy). */
function latest(view: SeatView, permanent: PermanentView): PermanentView {
  for (const player of view.players) {
    for (const candidate of [...player.battleArea, ...(player.breeding ? [player.breeding] : [])]) {
      if (candidate.permanentId === permanent.permanentId) return candidate;
    }
  }
  return permanent;
}

const STALL_MS = 15_000;

/**
 * True when the engine has been resolving for a long time with nobody able to act.
 * The preview engine can occasionally wedge mid-effect (issue #47); this tells the
 * players instead of leaving them waiting, and logs what it was busy with.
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

function CardDetail({ info, compact = false }: { info: CardInfo | undefined; compact?: boolean }) {
  const { t } = useTranslation("digimon");
  if (!info) {
    return compact ? null : (
      <div className="rounded-lg border border-dashed border-[var(--d-1f3a2c,#1f3a2c)] p-4 text-center text-xs text-[var(--d-4f7a63,#4f7a63)]">{t("table.inspectHint")}</div>
    );
  }
  const sections: [string, string][] = [
    [t("table.effect"), info.effectText],
    [t("table.inherited"), info.inheritedEffectText],
    [t("table.securityEffect"), info.securityEffectText],
  ].filter(([, text]) => text.length > 0) as [string, string][];
  return (
    <article className="flex gap-3 rounded-lg border border-[var(--d-1f3a2c,#1f3a2c)] bg-[var(--d-08140e,#08140e)] p-3 text-sm">
      <CardFace info={info} width={compact ? 84 : 120} />
      <div className="min-w-0 flex-1">
        <h3 className="font-bold text-[var(--d-39ff88,#39ff88)]">{info.name}</h3>
        <p className="mb-2 font-['JetBrains_Mono_Variable'] text-[11px] text-[var(--d-8fd1aa,#8fd1aa)]">
          {[info.cardId, info.level ? `Lv.${info.level}` : null, info.colors.join("/"), info.dp ? `${info.dp} DP` : null, info.playCost !== null ? `◆${info.playCost}` : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className={compact ? "max-h-[28vh] overflow-y-auto" : ""}>
          {sections.map(([title, text]) => (
            <div key={title} className="mb-2">
              <p className="font-['JetBrains_Mono_Variable'] text-[10px] uppercase tracking-widest text-[var(--d-22d3ee,#22d3ee)]">{title}</p>
              <p className="whitespace-pre-line text-[13px] leading-snug">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}

function GameLog({ lines, label, seat }: { lines: LogLine[]; label: string; seat: Seat }) {
  const { t } = useTranslation("digimon");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [lines.length]);
  return (
    <section aria-label={label} className="flex min-h-0 flex-1 flex-col rounded-lg border border-[var(--d-1f3a2c,#1f3a2c)] bg-[var(--d-08140e,#08140e)]">
      <h2 className="border-b border-[var(--d-1f3a2c,#1f3a2c)] px-3 py-2 font-['JetBrains_Mono_Variable'] text-[10px] uppercase tracking-[0.2em] text-[var(--d-5fbf8a,#5fbf8a)]">{label}</h2>
      <div className="max-h-72 min-h-0 flex-1 overflow-y-auto px-3 py-2 text-[12px] leading-relaxed lg:max-h-none">
        {lines.slice(-60).map((line, index) => (
          <p key={index} className={line.seat === seat ? "text-[var(--d-b8ffd6,#b8ffd6)]" : line.seat === null ? "text-[var(--d-9fc4b1,#9fc4b1)]" : "text-[var(--d-ffc7c1,#ffc7c1)]"}>
            {t(`log.${line.key}`, line.values)}
          </p>
        ))}
        <div ref={end} />
      </div>
    </section>
  );
}
