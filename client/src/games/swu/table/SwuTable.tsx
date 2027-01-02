import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { MatchEffects } from "../../shared/hud/MatchEffects";
import { MatchLog } from "../../shared/hud/MatchLog";
import { SeatAvatar } from "../../shared/hud/SeatAvatar";
import { TurnTrack } from "../../shared/hud/TurnTrack";
import { MatchScene } from "../../shared/table/MatchScene";
import { ConcedeButton, HandFan, panel, Pile, Pips, TableDialog } from "../../shared/table/tableKit";

import type { CardInfo, CardView, LogMessage, LogPart, PlayerView, PromptState, Seat, SeatView, SwuAction } from "../engine/types";
import { PLAYER_ID } from "../engine/types";
import { SwuCard } from "./SwuCard";

/** The engine's phases of a round, in order. */
const PHASES = ["action", "regroup"];

export interface SwuTableProps {
  view: SeatView;
  names: Record<Seat, string>;
  cards: Record<string, CardInfo>;
  log: LogMessage[];
  rejection: string | null;
  onAct: (action: SwuAction) => void;
  onConcede: () => void;
}

/** Joins a log entry's text and its player and card references for display. */
function logText(part: LogPart | LogPart[]): string {
  if (Array.isArray(part)) return part.map(logText).join("");
  if (typeof part === "string" || typeof part === "number") return String(part);
  return part?.name ?? "";
}

/**
 * The Star Wars: Unlimited table, laid out like the paper mat: space on the
 * left, ground on the right, both bases and leaders between them, the opponent
 * on top. The open question, the inspected card and the log sit on the right.
 * Display only: cards the engine marks selectable are clickable, and the
 * prompt's own buttons answer it.
 */
export function SwuTable({ view, names, cards, log, rejection, onAct, onConcede }: SwuTableProps) {
  const { t } = useTranslation("swu");
  const [inspected, setInspected] = useState<CardView | null>(null);
  const [discardOf, setDiscardOf] = useState<Seat | null>(null);
  const me = view.seat;
  const other: Seat = me === "player_one" ? "player_two" : "player_one";
  const you = view.players[PLAYER_ID[me]];
  const them = view.players[PLAYER_ID[other]];
  const prompt = you.promptState ?? {};

  const pick = (uuid: string) => onAct({ type: "card", uuid });
  const slot = (card: CardView, i: number, size: "sm" | "md" | "wide" = "md") => (
    <SwuCard key={card.uuid ?? `${card.zone}-${i}`} card={card} info={card.id ? cards[card.id] : undefined} pick={pick} inspect={setInspected} size={size} />
  );

  const status = view.winner
    ? t(view.winner === me ? "status.won" : "status.lost")
    : view.ended
      ? t("status.ended")
      : view.actors.includes(me)
        ? t("status.yourDecision")
        : t("status.waiting", { name: names[other] });

  const info = inspected?.id ? cards[inspected.id] : undefined;

  const arena = (player: PlayerView, seat: Seat, zone: "spaceArena" | "groundArena", place: string) => (
    <div role="group" aria-label={`${names[seat]}: ${t(`zone.${zone}`)}`} className={`relative flex min-h-28 flex-wrap items-start justify-center gap-2 rounded-xl border border-(--m-line) bg-(--m-zone) p-2 pt-7 ${seat === me ? "content-start" : "content-start lg:content-end"} ${place}`}>
      <span aria-hidden="true" className="absolute right-2 top-1.5 text-[11px] font-bold text-(--m-dim)">{t(`zone.${zone}`)}</span>
      {player.cardPiles[zone].map((card, n) => slot(card, n))}
    </div>
  );
  const command = (player: PlayerView, seat: Seat, place: string) => {
    const mine = seat === me;
    const discard = player.cardPiles.discard;
    const choosing = discard.some((card) => card.selectable);
    return (
      <section data-testid={`hud-${seat}`} data-hud-seat={seat} aria-label={t("zone.side", { name: names[seat] })} className={`col-span-2 flex min-w-0 flex-col gap-2 lg:col-span-1 ${mine ? "lg:flex-col" : "lg:flex-col-reverse"} ${place}`}>
        <div className={`flex items-center justify-center gap-2 lg:gap-1.5 ${mine ? "lg:flex-col" : "lg:flex-col-reverse"}`}>
          {player.base && (
            <div className="flex flex-col items-center">
              {slot(player.base, 0, "wide")}
              <span aria-hidden="true" className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-(--m-line)">
                <span className="block h-full bg-(--m-accent)" style={{ width: `${100 - (100 * (player.base.damage ?? 0)) / (player.base.hp || 1)}%` }} />
              </span>
              <span className="text-xs font-semibold tabular-nums">{t("hud.base", { damage: player.base.damage ?? 0, hp: player.base.hp ?? 0 })}</span>
            </div>
          )}
          {player.leaders.filter((leader) => leader.zone === "base").map((leader, n) => slot(leader, n, "wide"))}
        </div>
        <div className="flex items-start justify-center gap-2">
          <Pile label={t("zone.deck")} count={player.numCardsInDeck} />
          <div className="flex min-w-0 flex-1 flex-col items-center gap-0.5 text-center text-xs">
            <strong className="flex max-w-full items-center gap-1.5 text-sm lg:flex-col lg:gap-0.5"><SeatAvatar name={names[seat]} mine={mine} /><span className="max-w-full truncate">{names[seat]}</span></strong>
            {player.hasInitiative && <span className="rounded bg-(--m-accent) px-1.5 font-semibold text-(--m-on-accent)">{t("hud.initiative")}</span>}
            {!mine && <span>{t("hud.hand", { n: player.cardPiles.hand.length })}</span>}
            <span aria-hidden="true" className="tabular-nums">{player.availableResources}/{player.cardPiles.resources.length}</span>
            <Pips ready={player.availableResources} total={player.cardPiles.resources.length} label={t("hud.resources", { ready: player.availableResources, total: player.cardPiles.resources.length })} className="h-3.5 w-2.5 rounded-xs" />
            {player.forceToken?.active && <span className="text-[#8fd3ff]">{t("hud.force")}</span>}
          </div>
          <Pile label={t("zone.discard")} count={discard.length} onOpen={() => setDiscardOf(seat)} />
        </div>
        {/* a question can ask for a card in a discard pile: lay the pile out */}
        {choosing && (
          <div role="group" aria-label={t("zone.discardOf", { name: names[seat] })} className="flex gap-2 overflow-x-auto pb-1">{discard.map((card, n) => slot(card, n, "sm"))}</div>
        )}
      </section>
    );
  };

  return (
    <MatchScene scene="swu" testId="swu-table" className="gap-2">
      <div className="grid flex-1 grid-cols-2 content-start gap-2 lg:content-stretch lg:grid-cols-[minmax(0,1fr)_13rem_minmax(0,1fr)_15rem] xl:grid-cols-[minmax(0,1fr)_13rem_minmax(0,1fr)_19rem] lg:grid-rows-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        {command(them, other, "lg:col-start-2 lg:row-start-1 lg:justify-end")}
        {arena(them, other, "spaceArena", "lg:col-start-1 lg:row-start-1")}
        {arena(them, other, "groundArena", "lg:col-start-3 lg:row-start-1")}
        {arena(you, me, "spaceArena", "lg:col-start-1 lg:row-start-2")}
        {arena(you, me, "groundArena", "lg:col-start-3 lg:row-start-2")}
        {command(you, me, "lg:col-start-2 lg:row-start-2")}

        <div className="col-span-2 flex min-h-28 min-w-0 lg:col-span-3 lg:col-start-1 lg:row-start-3">
          <HandFan label={t("zone.yourHand")}>{you.cardPiles.hand.map((card, n) => slot(card, n))}</HandFan>
        </div>

        <aside className="contents lg:col-start-4 lg:row-span-3 lg:row-start-1 lg:flex lg:max-h-[calc(100dvh-1.5rem)] lg:min-h-0 lg:flex-col lg:gap-2">
          {/* on phones the question stays at the bottom of the screen */}
          <section aria-label={t("prompt.label")} className={`${panel} sticky bottom-2 z-30 col-span-2 max-h-[46dvh] overflow-y-auto border-(--m-accent)/60 px-3 py-2 lg:static lg:order-last lg:max-h-[60dvh] lg:shrink-0`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <strong role="status" className="font-display text-lg text-(--m-accent)">{status}</strong>
              <TurnTrack phases={PHASES} current={view.phase} label={(phase) => t(`phase.${phase}`, { defaultValue: phase })} />
            </div>
            {rejection && <p role="alert" className="mt-1 rounded bg-red-900 px-2 py-1 text-sm text-white">{t("status.rejected", { reason: rejection })}</p>}
            {!view.ended && <Prompt prompt={prompt} you={you} them={them} cards={cards} onAct={onAct} />}
          </section>
          <div className={`${panel} order-last col-span-2 flex min-h-0 flex-col gap-3 overflow-y-auto p-3 lg:order-first lg:flex-1`}>
          {info ? (
            <div className="text-sm">
              <h2 className="font-display text-lg text-(--m-accent)">{info.title}</h2>
              {info.subtitle && <p className="text-[#e8ecf4]/70">{info.subtitle}</p>}
              <p className="text-[#e8ecf4]/80">
                {[
                  info.types.map((type) => t(`type.${type}`, { defaultValue: type })).join(" · "),
                  info.cost != null ? t("stat.cost", { n: info.cost }) : null,
                  inspected?.power !== undefined ? t("stat.power", { n: inspected.power }) : null,
                  inspected?.hp !== undefined ? t("stat.hp", { n: inspected.hp }) : null,
                  info.arena ? t(`arena.${info.arena}`, { defaultValue: info.arena }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {info.traits.length > 0 && <p className="text-xs uppercase tracking-wide text-[#8fd3ff]">{info.traits.join(" · ")}</p>}
              {info.text && <p className="mt-1 whitespace-pre-line">{info.text}</p>}
              {info.deployBox && <p className="mt-1 whitespace-pre-line text-[#e8ecf4]/80">{info.deployBox}</p>}
              {info.epicAction && <p className="mt-1 whitespace-pre-line text-[#e8ecf4]/80">{info.epicAction}</p>}
              {inspected?.unimplemented && <p className="mt-1 text-amber-400">{t("card.unimplemented")}</p>}
            </div>
          ) : (
            <p className="text-sm text-[#e8ecf4]/60">{t("inspect.hint")}</p>
          )}

          <section aria-label={t("log.label")} className="flex min-h-0 flex-col max-lg:hidden lg:mt-auto">
            <h3 className="mb-1 text-xs font-bold text-(--m-accent)">{t("log.label")}</h3>
            <Log entries={log} />
          </section>
          {!view.ended && <ConcedeButton label={t("action.concede")} confirmLabel={t("action.confirmConcede")} onConcede={onConcede} />}
          </div>
        </aside>
      </div>

      {discardOf && (
        <TableDialog title={t("zone.discardOf", { name: names[discardOf] })} closeLabel={t("close")} onClose={() => setDiscardOf(null)}>
          <div className="flex flex-wrap gap-2">{[...view.players[PLAYER_ID[discardOf]].cardPiles.discard].reverse().map((card, n) => slot(card, n))}</div>
        </TableDialog>
      )}
      {/* the side panel shows the log on wide screens */}
      <div className="lg:hidden">
        <MatchLog lines={log.map((entry, id) => ({ id, text: logText(entry.message) }))} names={names} seat={me} />
      </div>
      <MatchEffects moment={view} cues={view.cues} seat={me} names={names} winner={view.winner} />
    </MatchScene>
  );
}

function Log({ entries }: { entries: LogMessage[] }) {
  const [box, setBox] = useState<HTMLOListElement | null>(null);
  useEffect(() => {
    if (box) box.scrollTop = box.scrollHeight;
  }, [box, entries.length]);
  return (
    <ol ref={setBox} tabIndex={0} className="max-h-[40vh] overflow-y-auto text-xs lg:max-h-[26vh] leading-snug text-[#e8ecf4]/80">
      {entries.map((entry, i) => (
        <li key={i} className="border-b border-[#3a4660]/40 py-0.5">{logText(entry.message)}</li>
      ))}
    </ol>
  );
}

/** The open prompt: its title, any cards it displays, its inputs and its buttons. */
function Prompt({ prompt, you, them, cards, onAct }: { prompt: PromptState; you: PlayerView; them: PlayerView; cards: Record<string, CardInfo>; onAct: (action: SwuAction) => void }) {
  const { t } = useTranslation("swu");
  const [number, setNumber] = useState<number | null>(null);
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const promptUuid = prompt.promptUuid;
  // A new prompt starts with fresh inputs.
  useEffect(() => {
    setNumber(null);
    setAmounts({});
  }, [promptUuid]);

  const buttons = prompt.buttons ?? [];
  const title = prompt.menuTitle || prompt.promptTitle;
  const distribute = prompt.distributeAmongTargets;
  const targets = distribute
    ? [you, them].flatMap((player) => [player.base, ...player.leaders, ...player.cardPiles.groundArena, ...player.cardPiles.spaceArena]).filter((card) => card?.selectable && card.uuid)
    : [];
  const given = Object.values(amounts).reduce((sum, n) => sum + n, 0);

  return (
    <div className="mt-1 flex flex-col gap-2">
      {title && <p className="text-sm">{title}</p>}

      {(prompt.displayCards ?? []).length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {prompt.displayCards!.map((card) => {
            const name = [card.name, card.displayText].filter(Boolean).join(" — ") || card.cardUuid;
            const image = card.id ? cards[card.id]?.image : null;
            const canChoose = (prompt.perCardButtons ?? []).length === 0 && (card.selectionState === "selectable" || card.selectionState === "selected");
            return (
              <li key={card.cardUuid} className={`flex min-w-[120px] flex-col gap-1 rounded border p-1.5 text-xs ${card.selectionState === "selected" ? "border-[#ffd166]" : "border-[#3a4660]"}`}>
                {image && <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} className="h-28 self-center rounded" />}
                <span>{name}</span>
                {canChoose && (
                  <button type="button" onClick={() => onAct({ type: "value", value: card.cardUuid })} className="min-h-9 rounded bg-[#26314a] px-2">
                    {t(card.selectionState === "selected" ? "prompt.unchoose" : "prompt.choose")}
                  </button>
                )}
                {card.selectionState !== "viewOnly" &&
                  (prompt.perCardButtons ?? []).map((button) => (
                    <button key={button.arg} type="button" onClick={() => onAct({ type: "perCard", arg: button.arg, cardUuid: card.cardUuid, method: button.method })} className="min-h-9 rounded bg-[#26314a] px-2">
                      {button.text}
                    </button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}

      {prompt.selectNumber && (
        <div className="flex flex-wrap items-center gap-2">
          {Array.from({ length: prompt.selectNumber.max - prompt.selectNumber.min + 1 }, (_, i) => prompt.selectNumber!.min + i).map((n) => (
            <button key={n} type="button" aria-pressed={number === n} onClick={() => setNumber(n)} className={`min-h-11 min-w-11 rounded border ${number === n ? "border-(--m-accent) bg-(--m-accent)/20" : "border-[#3a4660]"}`}>
              {n}
            </button>
          ))}
          <button type="button" disabled={number === null} onClick={() => number !== null && onAct({ type: "value", value: number })} className="min-h-11 rounded bg-(--m-accent) px-3 font-semibold text-(--m-on-accent) disabled:opacity-40">
            {t("prompt.confirm")}
          </button>
        </div>
      )}

      {(prompt.dropdownListOptions ?? []).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {prompt.dropdownListOptions!.map((option) => (
            <button key={option} type="button" onClick={() => onAct({ type: "value", value: option })} className="min-h-11 rounded border border-[#3a4660] px-3 hover:bg-[#26314a]">
              {option}
            </button>
          ))}
        </div>
      )}

      {distribute && (
        <div className="flex flex-col gap-1 text-sm">
          <p>{t("prompt.distribute", { given, total: distribute.amount })}</p>
          {targets.map((card) => (
            <div key={card.uuid} className="flex items-center gap-2">
              <span className="flex-1 truncate">{card.name}</span>
              <button type="button" aria-label={t("prompt.less", { name: card.name })} onClick={() => setAmounts({ ...amounts, [card.uuid!]: Math.max(0, (amounts[card.uuid!] ?? 0) - 1) })} className="min-h-9 min-w-9 rounded border border-[#3a4660]">−</button>
              <span className="w-6 text-center tabular-nums">{amounts[card.uuid!] ?? 0}</span>
              <button type="button" aria-label={t("prompt.more", { name: card.name })} disabled={given >= distribute.amount} onClick={() => setAmounts({ ...amounts, [card.uuid!]: (amounts[card.uuid!] ?? 0) + 1 })} className="min-h-9 min-w-9 rounded border border-[#3a4660] disabled:opacity-40">+</button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => onAct({ type: "distribute", values: Object.entries(amounts).map(([uuid, amount]) => ({ uuid, amount })) })}
            className="min-h-11 self-start rounded bg-(--m-accent) px-3 font-semibold text-(--m-on-accent)"
          >
            {t("prompt.confirm")}
          </button>
        </div>
      )}

      {buttons.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {buttons.map((button, i) => (
            <button
              key={`${button.arg}-${i}`}
              disabled={button.disabled}
              type="button"
              onClick={() => onAct({ type: "button", arg: button.arg, uuid: button.uuid, method: button.method })}
              className="min-h-11 rounded bg-(--m-accent) px-3 font-semibold text-(--m-on-accent) enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {button.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
