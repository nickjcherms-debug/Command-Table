import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, CardView, CounterChoice, DecisionRequest, DecisionResponse, Intent, Seat, SeatView } from "../engine/types";
import { CardFace } from "./CardFace";
import { indexVisibleCards } from "./visibleCards";

interface PromptProps {
  view: SeatView;
  seat: Seat;
  decision: DecisionRequest | undefined;
  cards: Record<string, CardInfo>;
  submit: (intent: Intent) => void;
}

const button = "min-h-10 rounded border border-[var(--d-39ff88,#39ff88)] px-3 text-sm font-semibold text-[var(--d-d9ffe9,#d9ffe9)] hover:bg-[var(--d-39ff88,#39ff88)]/15 disabled:opacity-40";
const primary = "min-h-10 rounded bg-[var(--d-39ff88,#39ff88)] px-4 text-sm font-bold text-[var(--d-on,#05080a)] hover:bg-[var(--d-7dffb4,#7dffb4)] disabled:opacity-40";

function parseCounters(json: string | undefined): CounterChoice[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? (parsed as CounterChoice[]) : [];
  } catch {
    return [];
  }
}

function Panel({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <div role="dialog" aria-label={title} className="rounded-lg border border-[var(--d-39ff88,#39ff88)] bg-[var(--d-06110c,#06110c)]/95 p-4 shadow-[0_0_24px_rgba(57,255,136,0.25)]">
      <h2 className="mb-1 text-base font-bold text-[var(--d-39ff88,#39ff88)]">{title}</h2>
      {text && <p className="mb-3 whitespace-pre-line text-sm text-[var(--d-b8e8cc,#b8e8cc)]">{text}</p>}
      {children}
    </div>
  );
}

/** The prompt the engine is waiting on from this seat, if any. */
export function SeatPrompt({ view, seat, decision, cards, submit }: PromptProps) {
  const { t } = useTranslation("digimon");
  const index = useMemo(() => indexVisibleCards(view, decision), [view, decision]);
  const nameOf = (id: string) => cards[index.get(id)?.cardId ?? ""]?.name ?? "?";

  const pending = view.pendingDecision;
  if (pending?.kind === "mulligan" && pending.seat === seat) {
    return (
      <Panel title={t("prompts.mulligan")}>
        <div className="flex gap-2">
          <button type="button" className={primary} onClick={() => submit({ type: "mulligan", keep: true })}>{t("prompts.keep")}</button>
          <button type="button" className={button} onClick={() => submit({ type: "mulligan", keep: false })}>{t("prompts.redraw")}</button>
        </div>
      </Panel>
    );
  }

  if (decision && decision.seat === seat && decision.kind !== "mulligan") {
    return <DecisionPrompt key={decision.decisionId} decision={decision} index={index} cards={cards} submit={submit} />;
  }

  const combat = view.combatWindow;
  if (combat && combat.seat === seat) {
    switch (combat.kind) {
      case "block":
        return (
          <Panel title={t("prompts.block")}>
            <div className="flex flex-wrap gap-2">
              {combat.eligiblePermanentIds.map((id) => (
                <button key={id} type="button" className={primary} onClick={() => submit({ type: "declareBlock", blockerPermanentId: id })}>
                  {t("prompts.blockWith", { name: nameOf(id) })}
                </button>
              ))}
              {!combat.mustBlock && <button type="button" className={button} onClick={() => submit({ type: "declineBlock" })}>{t("prompts.noBlock")}</button>}
            </div>
          </Panel>
        );
      case "counter":
        return (
          <Panel title={t("prompts.counter")}>
            <div className="flex flex-wrap gap-2">
              {parseCounters(combat.eligibleCountersJson).map((counter) => (
                <button
                  key={`${counter.instanceId}:${counter.effectKey}`}
                  type="button"
                  className={primary}
                  onClick={() => submit({ type: "respondCounter", sourceInstanceId: counter.instanceId, effectKey: counter.effectKey })}
                >
                  {t("prompts.useCounter", { description: counter.description })}
                </button>
              ))}
              <button type="button" className={button} onClick={() => submit({ type: "respondCounter" })}>{t("prompts.noCounter")}</button>
            </div>
          </Panel>
        );
      case "alliance":
        return (
          <Panel title={t("prompts.alliance")}>
            <div className="flex flex-wrap gap-2">
              {combat.eligiblePermanentIds.map((id) => (
                <button key={id} type="button" className={primary} onClick={() => submit({ type: "respondAlliance", allyPermanentId: id })}>
                  {t("prompts.allyWith", { name: nameOf(id) })}
                </button>
              ))}
              <button type="button" className={button} onClick={() => submit({ type: "respondAlliance" })}>{t("prompts.noAlly")}</button>
            </div>
          </Panel>
        );
      case "evade":
      case "barrier": {
        const type = combat.kind === "evade" ? "respondEvade" : "respondBarrier";
        return (
          <Panel title={t(combat.kind === "evade" ? "prompts.evade" : "prompts.barrier")}>
            <div className="flex gap-2">
              <button type="button" className={primary} onClick={() => submit({ type, permanentId: combat.permanentId, accept: true })}>{t("prompts.yes")}</button>
              <button type="button" className={button} onClick={() => submit({ type, permanentId: combat.permanentId, accept: false })}>{t("prompts.no")}</button>
            </div>
          </Panel>
        );
      }
    }
  }
  return null;
}

function DecisionPrompt({
  decision,
  index,
  cards,
  submit,
}: {
  decision: DecisionRequest;
  index: Map<string, CardView>;
  cards: Record<string, CardInfo>;
  submit: (intent: Intent) => void;
}) {
  const { t } = useTranslation("digimon");
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    setPicked([]);
  }, [decision.decisionId]);
  const options = decision.options ?? {};
  const respond = (response: DecisionResponse) => submit(respondWith(decision, response));
  const title = decision.promptText || t("title");
  const sourceCard = decision.sourceCardId ? cards[decision.sourceCardId] : undefined;
  const effectText = options.effectText || (decision.kind === "selectCards" ? sourceCard?.effectText : undefined);

  switch (decision.kind) {
    case "optional":
      return (
        <Panel title={title} text={effectText}>
          <div className="flex gap-2">
            <button type="button" className={primary} onClick={() => respond({ kind: "optional", accept: true })}>{t("prompts.yes")}</button>
            <button type="button" className={button} onClick={() => respond({ kind: "optional", accept: false })}>{t("prompts.no")}</button>
          </div>
        </Panel>
      );
    case "chooseOption":
      return (
        <Panel title={title} text={effectText}>
          <div className="flex flex-col gap-2">
            {(options.choices ?? []).map((choice, optionIndex) => (
              <button key={choice + optionIndex} type="button" className={button} onClick={() => respond({ kind: "chooseOption", optionIndex })}>
                {choice}
              </button>
            ))}
          </div>
        </Panel>
      );
    case "chooseTargets":
    case "selectCards": {
      const candidates = new Set(options.candidateInstanceIds ?? []);
      const shown = options.visibleInstanceIds?.length ? options.visibleInstanceIds : [...candidates];
      const min = options.min ?? 0;
      const max = options.max ?? Math.max(min, 1);
      const toggle = (id: string) =>
        setPicked((current) => (current.includes(id) ? current.filter((x) => x !== id) : current.length < max ? [...current, id] : max === 1 ? [id] : current));
      return (
        <Panel title={title} text={effectText}>
          <p className="mb-2 text-xs text-[var(--d-8fd1aa,#8fd1aa)]">{t("prompts.chooseCount", { min, max })}</p>
          <div className="mb-3 flex max-h-[44vh] flex-wrap gap-2 overflow-y-auto">
            {shown.map((id) => {
              const card = index.get(id);
              const selectable = candidates.has(id);
              const info = card?.cardId ? cards[card.cardId] : undefined;
              return (
                <button key={id} type="button" disabled={!selectable} onClick={() => toggle(id)} className="rounded disabled:opacity-35" aria-pressed={picked.includes(id)}>
                  <CardFace info={info} faceDown={!card?.cardId} width={74} highlighted={picked.includes(id)} />
                  {info && (
                    <span className="block max-w-24 break-words text-xs">
                      {info.name}
                      <span className="block font-semibold">{info.types.join(" · ")}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={primary}
            disabled={picked.length < min || picked.length > max}
            onClick={() => respond(decision.kind === "chooseTargets" ? { kind: "chooseTargets", instanceIds: picked } : { kind: "selectCards", instanceIds: picked })}
          >
            {t("prompts.confirm")}
          </button>
        </Panel>
      );
    }
    case "orderCards":
    case "orderTriggers": {
      const keys = decision.kind === "orderCards" ? (options.visibleInstanceIds ?? options.candidateInstanceIds ?? []) : (options.triggerKeys ?? []);
      const labelFor = (key: string, position: number) =>
        decision.kind === "orderCards"
          ? (cards[index.get(key)?.cardId ?? ""]?.name ?? key)
          : (options.triggerDescriptions?.[position] ?? cards[options.triggerCardIds?.[position] ?? ""]?.name ?? key);
      return (
        <Panel title={title} text={t("prompts.orderHint")}>
          <div className="mb-3 flex flex-col gap-1.5">
            {keys.map((key, position) => {
              const order = picked.indexOf(key);
              return (
                <button
                  key={key}
                  type="button"
                  disabled={order >= 0}
                  onClick={() => setPicked((current) => [...current, key])}
                  className="flex min-h-9 items-center gap-2 rounded border border-[var(--d-1f6b45,#1f6b45)] px-2 text-left text-sm text-[var(--d-d9ffe9,#d9ffe9)] disabled:border-[var(--d-39ff88,#39ff88)]"
                >
                  <span className="w-5 text-center font-bold text-[var(--d-39ff88,#39ff88)]">{order >= 0 ? order + 1 : ""}</span>
                  {labelFor(key, position)}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <button type="button" className={primary} disabled={picked.length !== keys.length} onClick={() => respond(decision.kind === "orderCards" ? { kind: "orderCards", order: picked } : { kind: "orderTriggers", order: picked })}>
              {t("prompts.confirm")}
            </button>
            <button type="button" className={button} onClick={() => setPicked([])}>{t("prompts.reset")}</button>
          </div>
        </Panel>
      );
    }
    default:
      return null;
  }
}

function respondWith(decision: DecisionRequest, response: DecisionResponse): Intent {
  return { type: "respondDecision", decisionId: decision.decisionId, response };
}
