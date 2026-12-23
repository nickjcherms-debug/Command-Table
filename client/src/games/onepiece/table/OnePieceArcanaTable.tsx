import type { TFunction } from "i18next";

import type { CardDefinition, CardInstance, GameAction, GameSnapshot, PlayerView } from "../engine/types";
import { actionText } from "./actionText";

const TRACK = ["Refresh", "Draw", "DON", "Main", "End"] as const;

interface Props {
  snapshot: GameSnapshot;
  dispatch: (action: GameAction) => void;
  cardById: (id: string) => CardDefinition | undefined;
  t: TFunction<"onepiece">;
  onToggleLayout: () => void;
}

/**
 * The Arcana layout ("Combat Banner"): the opposing player folds into one strip,
 * the board fills the middle, and while a battle is on a banner sets attack
 * against defense with the block and counter choices. Your hand sits in the
 * dock with each card's Counter value large, so a counter is one tap.
 * Display only: every power, count and choice comes from the engine snapshot.
 */
export function OnePieceArcanaTable({ snapshot, dispatch, cardById, t, onToggleLayout }: Props) {
  const current = snapshot.players[snapshot.activeSeat];
  const opposing = snapshot.players[snapshot.activeSeat === 0 ? 1 : 0];
  const actions = snapshot.legalActions;
  const battle = snapshot.battle;
  const inBattle = battle !== null && (snapshot.phase === "Blocker" || snapshot.phase === "Counter");
  const highlight = new Set(inBattle && battle ? [battle.attacker.instanceId, battle.defender.instanceId] : []);
  const nameOf = (card: CardInstance) => cardById(card.cardId)?.name ?? card.cardId;

  // Hand cards carry their own play and counter actions; battle choices sit on the banner.
  const railActions = actions.filter((action) => !["play", "counter", "block", "passBlock", "passCounter"].includes(action.type));

  return (
    <div data-testid="onepiece-arcana" className="flex flex-col gap-3">
      {/* the opposing player, folded into one strip */}
      <header className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-red-400/25 bg-[#1f0f12]/80 px-4 py-2.5 text-sm">
        <span className="font-semibold text-red-100">{opposing.name} · {nameOf(opposing.leader.card)}</span>
        <Stat label={t("life")} value={opposing.lifeCount} tone="text-red-300" />
        <span className="text-slate-300"><DonZones player={opposing} t={t} /></span>
        <Stat label={t("hand")} value={opposing.handCount} />
        <Stat label={t("deck")} value={opposing.deckCount} />
        <Stat label={t("trash")} value={opposing.trashCount} />
        <span className={`ml-auto rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider ${inBattle ? "bg-red-900 text-red-100" : "bg-emerald-950 text-emerald-200"}`}>
          {t("player", { number: snapshot.activeSeat + 1 })} · {t(`phase.${snapshot.phase}`)}
        </span>
      </header>

      {/* the board */}
      <section className="flex flex-col gap-3 rounded-2xl border border-emerald-900 bg-[radial-gradient(ellipse_at_center,#1d4436,#12261f_60%,#0b1417)] p-3 sm:p-5">
        <CharacterRow player={opposing} cardById={cardById} highlight={highlight} dim={inBattle} t={t} />

        {inBattle && battle ? (
          <section
            aria-label={t(`phase.${snapshot.phase}`)}
            className="grid items-center gap-4 rounded-2xl border border-amber-400/60 bg-[linear-gradient(90deg,rgba(76,29,29,0.95),rgba(15,23,42,0.97)_45%,rgba(15,23,42,0.97)_55%,rgba(74,52,16,0.95))] p-4 shadow-[0_18px_40px_rgba(0,0,0,0.55)] md:grid-cols-[220px_1fr_220px]"
          >
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-red-300">{t("battle.attacker")}</span>
              <span className="text-lg font-bold text-white">{nameOf(battle.attacker)}</span>
              <span className="text-xs text-slate-300">{t("battle.attackLine", { don: battle.attacker.attachedDon })}</span>
              <span className="text-4xl font-black tabular-nums text-red-300">{battle.attackPower}</span>
            </div>
            <div className="flex flex-col items-center gap-2.5 text-center">
              <span className="text-sm font-semibold uppercase tracking-[0.16em] text-amber-200">{t(`phase.${snapshot.phase}`)}</span>
              <div aria-hidden="true" className="relative h-3.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`absolute inset-y-0 left-0 ${battle.attackerWins ? "bg-gradient-to-r from-amber-700 to-amber-400" : "bg-gradient-to-r from-emerald-700 to-emerald-400"}`}
                  style={{ width: `${Math.min(battle.defensePower / Math.max(battle.attackPower, 1), 1) * 100}%` }}
                />
              </div>
              <span role="status" className="text-sm text-white">
                {battle.attackLead > 0
                  ? t("battle.short", { gap: battle.attackLead })
                  : battle.attackLead === 0
                    ? t("battle.even")
                    : t("battle.holding", { gap: Math.abs(battle.attackLead) })}
              </span>
              <div className="flex flex-wrap justify-center gap-2">
                {actions
                  .filter((action) => action.type === "block" || action.type === "passBlock" || action.type === "passCounter")
                  .map((action, i) => (
                    <button
                      key={`${action.type}-${i}`}
                      type="button"
                      onClick={() => dispatch(action)}
                      className={`min-h-11 rounded-lg px-4 text-sm ${
                        action.type === "block" ? "border border-amber-400 bg-amber-400/15 text-amber-100 hover:bg-amber-400/25" : "border border-slate-400 text-slate-100 hover:bg-white/5"
                      }`}
                    >
                      {actionText(t, action, snapshot, cardById)}
                    </button>
                  ))}
              </div>
            </div>
            <div className="flex flex-col gap-1 md:items-end md:text-right">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-200">{t("battle.defender")}</span>
              <span className="text-lg font-bold text-white">{nameOf(battle.defender)}</span>
              <span className="text-xs text-slate-300">{t("battle.defenseLine", { power: battle.defenderPower, counter: battle.counterPower })}</span>
              <span className="text-4xl font-black tabular-nums text-amber-200">{battle.defensePower}</span>
            </div>
          </section>
        ) : (
          <nav aria-label={t(`phase.${snapshot.phase}`)} className="flex items-center gap-2 py-1">
            <span className="text-sm font-semibold tracking-wider text-amber-200">{t("battle.turn", { turn: snapshot.turn })}</span>
            <ol className="flex flex-1 items-center">
              {TRACK.map((phase, i) => {
                const at = TRACK.indexOf(snapshot.phase as (typeof TRACK)[number]);
                return (
                  <li key={phase} className="flex flex-1 items-center last:flex-none">
                    <span
                      aria-current={i === at ? "step" : undefined}
                      className={`rounded-full px-3 py-1 text-xs font-semibold tracking-wide ${
                        i === at ? "bg-amber-400 text-slate-900" : i < at ? "border border-amber-400 text-amber-200" : "border border-emerald-800 text-emerald-300/70"
                      }`}
                    >
                      {t(`phase.${phase}`)}
                    </span>
                    {i < TRACK.length - 1 && <span aria-hidden="true" className={`mx-1 h-0.5 flex-1 ${i < at ? "bg-amber-400" : "bg-emerald-800"}`} />}
                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        <CharacterRow player={current} cardById={cardById} highlight={highlight} dim={inBattle} t={t} />
      </section>

      {/* your dock */}
      <section className="flex flex-col gap-4 rounded-2xl border border-amber-400/35 bg-[linear-gradient(180deg,rgba(23,19,10,0.95),rgba(11,20,23,0.99))] p-4 lg:flex-row">
        <div className="flex flex-col gap-2 lg:w-56 lg:shrink-0">
          <span className="font-semibold text-amber-200">{current.name} · {nameOf(current.leader.card)}</span>
          <span className="text-xs text-slate-400">{t("power", { power: current.leader.power })}</span>
          <div className="flex items-center gap-3" aria-label={`${t("life")} ${current.lifeCount}`}>
            <span aria-hidden="true" className="flex">
              {Array.from({ length: current.lifeCount }, (_, i) => (
                <span key={i} className="-ml-4 h-10 w-7 rounded border border-amber-700 bg-[repeating-linear-gradient(135deg,#3a2a0c_0_5px,#2a1e08_5px_10px)] first:ml-0" />
              ))}
            </span>
            <span className="text-xl font-black text-amber-200">{t("life")} {current.lifeCount}</span>
          </div>
          <span className="text-xs text-slate-300"><DonZones player={current} t={t} /></span>
          <span className="text-xs text-slate-400">{t("deck")}: {current.deckCount} · {t("trash")}: {current.trashCount}</span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
            {snapshot.phase === "Counter" ? t("battle.tapCounter") : t("hand")}
          </span>
          <div className="flex flex-wrap gap-2.5">
            {(current.hand ?? []).map((cardId, i) => {
              const card = cardById(cardId);
              if (!card) return null;
              const counter = actions.find((action) => action.type === "counter" && action.cardId === cardId);
              const play = actions.find((action) => action.type === "play" && action.cardId === cardId);
              const action = counter ?? play;
              return (
                <button
                  key={`${cardId}-${i}`}
                  type="button"
                  disabled={!action}
                  onClick={() => action && dispatch(action)}
                  aria-label={action ? actionText(t, action, snapshot, cardById) : card.name}
                  className={`flex h-32 w-28 flex-col justify-between rounded-lg border p-2 text-left transition-transform ${
                    action ? "border-amber-400/70 bg-gradient-to-br from-[#3f3214] to-[#17130a] hover:-translate-y-1.5" : "cursor-default border-slate-700 bg-slate-900 opacity-55"
                  }`}
                >
                  <span className="text-xs font-bold text-white">{card.name}</span>
                  <span className="text-[10px] text-slate-300">{t("battle.donCost", { cost: card.cost ?? 0 })} · {t("power", { power: card.power })}</span>
                  <span className={`self-end text-2xl font-black tabular-nums ${card.counter ? "text-amber-200" : "text-slate-500"}`}>
                    {card.counter ? `+${card.counter}` : "—"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:w-60 lg:shrink-0">
          {railActions.map((action, i) => (
            <button
              key={`${action.type}-${i}`}
              type="button"
              onClick={() => dispatch(action)}
              className={`min-h-11 rounded-lg px-3 py-2 text-left text-sm ${
                action.type === "advance" ? "bg-amber-400 font-bold text-slate-950 hover:bg-amber-300" : "border border-slate-700 bg-slate-800/80 hover:border-amber-400"
              }`}
            >
              {actionText(t, action, snapshot, cardById)}
            </button>
          ))}
          {snapshot.status === "setup" && <p className="text-sm text-slate-400">{t("openingPrompt", { number: snapshot.activeSeat + 1 })}</p>}
          <button type="button" onClick={onToggleLayout} className="mt-auto min-h-11 rounded-lg px-3 text-sm text-slate-400 hover:text-white">
            {t("layoutClassic")}
          </button>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, tone = "text-slate-300" }: { label: string; value: number; tone?: string }) {
  return (
    <span className={`text-xs font-semibold uppercase tracking-wider ${tone}`}>
      {label} {value}
    </span>
  );
}

function CharacterRow({ player, cardById, highlight, dim, t }: { player: PlayerView; cardById: Props["cardById"]; highlight: Set<string>; dim: boolean; t: TFunction<"onepiece"> }) {
  const cards = [{ card: player.leader.card, power: player.leader.power, leader: true }, ...player.characters.map((entry) => ({ ...entry, leader: false }))];
  return (
    <div className="flex min-h-36 flex-wrap items-center justify-center gap-3">
      {cards.map(({ card, power, leader }) => {
        const data = cardById(card.cardId);
        const lit = highlight.has(card.instanceId);
        return (
          <div
            key={card.instanceId}
            className={`flex h-32 w-24 flex-col justify-between rounded-lg border p-2 transition ${
              leader ? "border-2 border-amber-400/80 bg-gradient-to-br from-[#4a3410] to-[#1c1408]" : "border-white/15 bg-gradient-to-br from-slate-800 to-slate-950"
            } ${card.rested ? "rotate-90 scale-90 opacity-70" : ""} ${lit ? "opacity-100 shadow-[0_0_24px_rgba(248,113,113,0.6)] ring-2 ring-red-400" : dim ? "opacity-45" : ""}`}
          >
            {leader && <span className="text-[9px] font-semibold uppercase tracking-widest text-amber-200">{t("leader")}</span>}
            <span className="text-xs font-bold text-white">{data?.name}</span>
            {card.attachedDon > 0 && <span className="text-[10px] text-amber-200">{t("battle.donAttached", { n: card.attachedDon })}</span>}
            <span className="self-end text-base font-black tabular-nums text-white">{power}</span>
          </div>
        );
      })}
    </div>
  );
}

/** The total includes attached DON!!, which are no longer in the cost area. */
export function DonZones({ player, t }: { player: PlayerView; t: Props["t"] }) {
  const { ready, rested, total } = player.don;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-slate-200">
      <span>{t("deck")} · DON!! {10 - total}</span>
      <span>{t("costArea", { defaultValue: "Cost area" })} · {t("active")} {ready} / {t("rested")} {rested}</span>
      <span>{t("battle.donAttached", { n: total - ready - rested })}</span>
      <span className="border-l border-slate-500 pl-2">{t("stage")} —</span>
    </span>
  );
}
