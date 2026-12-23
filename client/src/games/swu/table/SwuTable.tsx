import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, CardView, LogMessage, LogPart, PlayerView, PromptState, Seat, SeatView, SwuAction } from "../engine/types";
import { PLAYER_ID } from "../engine/types";
import { SwuCard } from "./SwuCard";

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
 * The Star Wars: Unlimited table: the opponent's base, leader, arenas and
 * counts on top, the open prompt in the middle, yours below with your hand,
 * and the inspected card with the game log on the right. Display only: cards
 * the engine marks selectable are clickable, and the prompt's own buttons
 * answer it.
 */
export function SwuTable({ view, names, cards, log, rejection, onAct, onConcede }: SwuTableProps) {
  const { t } = useTranslation("swu");
  const [inspected, setInspected] = useState<CardView | null>(null);
  const [confirmingConcede, setConfirmingConcede] = useState(false);
  const me = view.seat;
  const other: Seat = me === "player_one" ? "player_two" : "player_one";
  const you = view.players[PLAYER_ID[me]];
  const them = view.players[PLAYER_ID[other]];
  const prompt = you.promptState ?? {};

  const pick = (uuid: string) => onAct({ type: "card", uuid });
  const slot = (card: CardView, i: number, size: "sm" | "md" = "md") => (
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

  return (
    <div data-testid="swu-table" className="mx-auto flex max-w-[1500px] flex-col gap-3 px-2 py-3 sm:px-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <main className="flex min-w-0 flex-col gap-2">
          <Side player={them} name={names[other]} seat={other} slot={slot} mirrored />

          <section aria-label={t("prompt.label")} className="rounded-xl border border-[#ffd166]/40 bg-[#141b2b]/90 px-3 py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <strong role="status" className="font-display text-lg text-[#ffd166]">{status}</strong>
              <span className="text-xs text-[#e8ecf4]/60">{t("status.phase", { phase: t(`phase.${view.phase}`, { defaultValue: view.phase }) })}</span>
            </div>
            {rejection && <p role="alert" className="mt-1 rounded bg-red-900/60 px-2 py-1 text-sm">{t("status.rejected", { reason: rejection })}</p>}
            {!view.ended && <Prompt prompt={prompt} you={you} them={them} onAct={onAct} />}
          </section>

          <Side player={you} name={names[me]} seat={me} slot={slot} />

          <section aria-label={t("zone.yourHand")} className="flex min-h-[110px] items-start gap-2 overflow-x-auto rounded-xl border border-[#3a4660] bg-[#0d1220]/80 px-2 py-2">
            {you.cardPiles.hand.length === 0 && <span className="text-xs text-[#e8ecf4]/40">{t("zone.yourHand")}</span>}
            {you.cardPiles.hand.map((card, i) => slot(card, i))}
          </section>
        </main>

        <aside className="flex flex-col gap-3 rounded-xl border border-[#3a4660] bg-[#0d1220]/80 p-3">
          {info ? (
            <div className="text-sm">
              <h2 className="font-display text-lg text-[#ffd166]">{info.title}</h2>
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

          <section aria-label={t("log.label")} className="flex min-h-0 flex-col">
            <h3 className="mb-1 text-xs uppercase tracking-wide text-[#ffd166]">{t("log.label")}</h3>
            <Log entries={log} />
          </section>

          <div className="flex justify-end lg:mt-auto">
            {!view.ended && (
              <button
                type="button"
                onClick={() => (confirmingConcede ? onConcede() : setConfirmingConcede(true))}
                onBlur={() => setConfirmingConcede(false)}
                className={`min-h-11 rounded px-3 text-sm ${confirmingConcede ? "bg-red-800 text-white" : "text-[#e8ecf4]/70 hover:text-white"}`}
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

function Log({ entries }: { entries: LogMessage[] }) {
  const [box, setBox] = useState<HTMLOListElement | null>(null);
  useEffect(() => {
    if (box) box.scrollTop = box.scrollHeight;
  }, [box, entries.length]);
  return (
    <ol ref={setBox} className="max-h-[40vh] overflow-y-auto text-xs leading-snug text-[#e8ecf4]/80">
      {entries.map((entry, i) => (
        <li key={i} className="border-b border-[#3a4660]/40 py-0.5">{logText(entry.message)}</li>
      ))}
    </ol>
  );
}

/** The open prompt: its title, any cards it displays, its inputs and its buttons. */
function Prompt({ prompt, you, them, onAct }: { prompt: PromptState; you: PlayerView; them: PlayerView; onAct: (action: SwuAction) => void }) {
  const { t } = useTranslation("swu");
  const [number, setNumber] = useState<number | null>(null);
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const promptUuid = prompt.promptUuid;
  // A new prompt starts with fresh inputs.
  useEffect(() => {
    setNumber(null);
    setAmounts({});
  }, [promptUuid]);

  const buttons = (prompt.buttons ?? []).filter((button) => !button.disabled);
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
            const canChoose = (prompt.perCardButtons ?? []).length === 0 && (card.selectionState === "selectable" || card.selectionState === "selected");
            return (
              <li key={card.cardUuid} className={`flex min-w-[120px] flex-col gap-1 rounded border p-1.5 text-xs ${card.selectionState === "selected" ? "border-[#ffd166]" : "border-[#3a4660]"}`}>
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
            <button key={n} type="button" aria-pressed={number === n} onClick={() => setNumber(n)} className={`min-h-11 min-w-11 rounded border ${number === n ? "border-[#ffd166] bg-[#ffd166]/20" : "border-[#3a4660]"}`}>
              {n}
            </button>
          ))}
          <button type="button" disabled={number === null} onClick={() => number !== null && onAct({ type: "value", value: number })} className="min-h-11 rounded bg-[#a8741a] px-3 font-semibold disabled:opacity-40">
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
            className="min-h-11 self-start rounded bg-[#a8741a] px-3 font-semibold"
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
              type="button"
              onClick={() => onAct({ type: "button", arg: button.arg, uuid: button.uuid, method: button.method })}
              className="min-h-11 rounded bg-[#a8741a] px-3 font-semibold text-white hover:bg-[#c58a22]"
            >
              {button.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Side({ player, name, seat, slot, mirrored = false }: { player: PlayerView; name: string; seat: Seat; slot: (card: CardView, i: number, size?: "sm" | "md") => ReactNode; mirrored?: boolean }) {
  const { t } = useTranslation("swu");
  const base = player.base;
  const arenas = (
    <div className="grid gap-2 sm:grid-cols-2">
      {(["spaceArena", "groundArena"] as const).map((arena) => (
        <div key={arena} aria-label={t(`zone.${arena}`)} role="group" className="flex min-h-[110px] flex-wrap items-start gap-2 rounded-lg border border-[#3a4660]/60 bg-[#0d1220]/60 p-2">
          <span className="w-full text-[10px] uppercase tracking-wide text-[#e8ecf4]/50">{t(`zone.${arena}`)}</span>
          {player.cardPiles[arena].map((card, i) => slot(card, i))}
        </div>
      ))}
    </div>
  );
  const plate = (
    <div data-testid={`hud-${seat}`} className="flex flex-wrap items-start gap-3">
      <div className="flex flex-col gap-1">
        <span className="font-display text-base">
          {name}
          {player.hasInitiative && <span className="ml-2 rounded bg-[#ffd166] px-1 text-xs text-black">{t("hud.initiative")}</span>}
        </span>
        <span className="text-xs text-[#e8ecf4]/80">{t("hud.resources", { ready: player.availableResources, total: player.cardPiles.resources.length })}</span>
        <span className="text-xs text-[#e8ecf4]/70">{t("hud.counts", { hand: player.cardPiles.hand.length, deck: player.numCardsInDeck, discard: player.cardPiles.discard.length })}</span>
        {player.forceToken?.active && <span className="text-xs text-[#8fd3ff]">{t("hud.force")}</span>}
      </div>
      {base && (
        <div className="flex flex-col items-center">
          {slot(base, 0, "md")}
          <span className="text-xs tabular-nums">{t("hud.base", { damage: base.damage ?? 0, hp: base.hp ?? 0 })}</span>
        </div>
      )}
      {player.leaders.filter((leader) => leader.zone === "base").map((leader, i) => slot(leader, i, "md"))}
      {/* every card, not only the count: prompts can ask for one of these */}
      {player.cardPiles.discard.length > 0 && (
        <div role="group" aria-label={t("zone.discardOf", { name })} className="flex min-w-0 max-w-full flex-col gap-1">
          <span className="text-[10px] uppercase tracking-wide text-[#e8ecf4]/50">{t("zone.discard")}</span>
          <div className="flex gap-2 overflow-x-auto pb-1">{player.cardPiles.discard.map((card, i) => slot(card, i, "sm"))}</div>
        </div>
      )}
    </div>
  );
  return (
    <section aria-label={t("zone.side", { name })} className="flex flex-col gap-2 rounded-xl border border-[#3a4660]/50 bg-[#10172a]/80 p-2">
      {mirrored ? (
        <>
          {plate}
          {arenas}
        </>
      ) : (
        <>
          {arenas}
          {plate}
        </>
      )}
    </section>
  );
}
