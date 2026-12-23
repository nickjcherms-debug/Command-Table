import { useState } from "react";
import { useTranslation } from "react-i18next";

import { primaryButton, quietButton } from "../../shared/table/tableKit";
import type { CardInfo, PromptAnswer, PromptView } from "../engine/types";

/**
 * The engine's question: one button per answer, toggles for picking cards
 * (within the engine's minimum and maximum), or a list to put in order. Picks
 * live in the table, so cards on the board toggle them too. The engine checks
 * every answer.
 */
export function PromptSheet({ prompt, cards, picked, onToggle, onAnswer }: {
  prompt: PromptView;
  cards: Record<string, CardInfo>;
  picked: string[];
  onToggle: (id: string) => void;
  onAnswer: (answer: PromptAnswer) => void;
}) {
  const { t } = useTranslation("onepiece");
  const [order, setOrder] = useState(() => prompt.options.map((option) => option.id));
  const source = prompt.sourceCardId ? cards[prompt.sourceCardId] : undefined;
  const nameOf = (option: PromptView["options"][number] | undefined) => (option?.cardId && cards[option.cardId]?.name) || option?.label || "";
  const move = (index: number, by: -1 | 1) =>
    setOrder((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item!);
      return next;
    });

  return (
    <section aria-label={t("match.prompt.title")} className="flex flex-col gap-2 text-sm">
      <h2 className="font-display text-base">{source?.name ?? prompt.title}</h2>
      <p className="whitespace-pre-line">{prompt.text || prompt.title}</p>
      {prompt.kind === "orderCards" ? (
        <>
          <p className="text-(--m-dim)">{t("match.prompt.order")}</p>
          <ol className="flex flex-col gap-1">
            {order.map((id, index) => {
              const name = nameOf(prompt.options.find((option) => option.id === id));
              return (
                <li key={id} className="flex items-center gap-2 rounded border border-(--m-line) pl-2">
                  <span className="flex-1">{index + 1}. {name}</span>
                  <button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t("match.prompt.up", { name })} className="min-h-11 min-w-11 disabled:opacity-30">↑</button>
                  <button type="button" disabled={index === order.length - 1} onClick={() => move(index, 1)} aria-label={t("match.prompt.down", { name })} className="min-h-11 min-w-11 disabled:opacity-30">↓</button>
                </li>
              );
            })}
          </ol>
          <button type="button" onClick={() => onAnswer({ selectedIds: order })} className={primaryButton}>{t("match.prompt.confirmOrder")}</button>
        </>
      ) : prompt.kind === "confirm" || prompt.kind === "chooseOption" ? (
        prompt.options.map((option, i) => (
          <button key={option.id} type="button" onClick={() => onAnswer({ optionId: option.id })} className={i === 0 ? primaryButton : quietButton}>{option.label}</button>
        ))
      ) : (
        <>
          <p className="text-(--m-dim)">{t("match.prompt.pick", { min: prompt.min, max: prompt.max })}</p>
          <ul className="flex flex-col gap-1">
            {prompt.options.map((option) => {
              const on = picked.includes(option.id);
              const info = option.cardId ? cards[option.cardId] : undefined;
              return (
                <li key={option.id}>
                  <button type="button" aria-pressed={on} onClick={() => onToggle(option.id)} className={`flex min-h-11 w-full items-center gap-2 rounded border px-2 py-1 text-left ${on ? "border-(--m-accent) bg-(--m-accent)/25" : "border-(--m-line)"}`}>
                    <span aria-hidden="true" className="w-4 font-bold">{on ? "✓" : ""}</span>
                    <span className="flex-1">{nameOf(option)}</span>
                    {info?.counter !== undefined && <span className="tabular-nums text-(--m-dim)">+{info.counter}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" disabled={picked.length < prompt.min || picked.length > prompt.max} onClick={() => onAnswer({ selectedIds: picked })} className={`${primaryButton} sticky bottom-0`}>
            {picked.length === 0 ? t("match.prompt.pass") : t("match.prompt.confirm", { n: picked.length })}
          </button>
        </>
      )}
    </section>
  );
}
