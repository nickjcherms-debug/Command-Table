import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardInfo, CardView, ChoiceAnswer, ChoiceView, Seat } from "../engine/types";
import { primaryButton, quietButton } from "../../shared/table/tableKit";
import { CardFace } from "./CardFace";
import type { useChoice } from "./useChoice";

/** What an effect asks: pick cards or players, or say where each looked-at card goes. The engine checks every answer. */
export function ChoiceSheet({ asked, others, viewer, cards, nameOf, ownerOf, onAnswer }: {
  asked: ReturnType<typeof useChoice> & { choice: ChoiceView };
  /** Other questions that may be answered first. */
  others: ChoiceView[];
  viewer: Seat;
  cards: Record<string, CardInfo>;
  nameOf: (cardId: string | undefined) => string;
  /** Whose card it is, for a card in play. */
  ownerOf: (cardId: string) => Seat | undefined;
  onAnswer: (choiceId: string, answer: ChoiceAnswer) => void;
}) {
  const { t } = useTranslation("lorcana");
  const { choice, picks, nextIds, canToggle, toggle, open } = asked;
  const byId = new Map(choice.cards.map((card) => [card.id, card]));
  const source = cards[byId.get(choice.sourceId)?.definitionId ?? ""];
  const answer = (value: ChoiceAnswer) => onAnswer(choice.id, value);
  const labelOf = (id: string) => {
    if (id === "player_one" || id === "player_two") return t(id === viewer ? "action.you" : "action.opponent");
    const card = byId.get(id);
    const owner = ownerOf(id);
    const notes = [owner && owner !== viewer && t("choice.theirs"), card?.exerted && t("card.exerted"), (card?.damage ?? 0) > 0 && t("card.damage", { n: card!.damage })].filter(Boolean);
    return notes.length > 0 ? `${nameOf(id)} (${notes.join(", ")})` : nameOf(id);
  };
  const n = choice.min === choice.max ? `${choice.max}` : `${choice.min}–${choice.max}`;
  const role = choice.roles?.[picks.length] ?? choice.roles?.at(-1);
  const listed = [...new Set([...picks, ...nextIds])];

  return (
    <section aria-label={t("choice.title")} className="flex flex-col gap-2 text-sm">
      <h2 className="font-grimoire text-lg font-bold">{nameOf(choice.sourceId)}</h2>
      {source?.text && <p className="whitespace-pre-line text-xs text-(--m-dim)">{source.text}</p>}
      {choice.looked ? (
        <LookedCards key={asked.key} looked={choice.looked} byId={byId} cards={cards} nameOf={nameOf} onAnswer={answer} />
      ) : (
        <>
          <p className="font-semibold">{choice.kind === "discard" ? t("choice.discard", { n }) : t("choice.pick", { n })}{role && ` · ${t(`choice.role.${role}`, { defaultValue: "" })}`}</p>
          <ul className="flex flex-col gap-1">
            {listed.map((id) => {
              const on = picks.includes(id);
              return (
                <li key={id}>
                  <button type="button" aria-pressed={on} disabled={!canToggle(id)} onClick={() => toggle(id)} className={`flex min-h-11 w-full items-center gap-2 rounded border px-2 py-1 text-left disabled:opacity-50 ${on ? "border-(--m-accent) bg-(--m-accent)/25" : "border-(--m-line)"}`}>
                    <span aria-hidden="true" className="w-4 shrink-0 font-bold">{on ? (choice.candidates.length > 1 ? picks.indexOf(id) + 1 : "✓") : ""}</span>
                    <span>{labelOf(id)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" disabled={picks.length < choice.min} onClick={() => answer({ picks })} className={`${primaryButton} sticky bottom-0 shrink-0`}>
            {picks.length === 0 && choice.min === 0 ? t("choice.none") : t("choice.confirm", { n: picks.length, max: choice.max })}
          </button>
        </>
      )}
      {choice.canDecline && <button type="button" onClick={() => answer({ decline: true })} className={quietButton}>{t("choice.decline")}</button>}
      {others.map((other) => (
        <button key={other.id} type="button" onClick={() => open(other.id)} className={quietButton}>{t("choice.first", { card: nameOf(other.sourceId) })}</button>
      ))}
    </section>
  );
}

function LookedCards({ looked, byId, cards, nameOf, onAnswer }: {
  looked: NonNullable<ChoiceView["looked"]>;
  byId: Map<string, CardView>;
  cards: Record<string, CardInfo>;
  nameOf: (cardId: string | undefined) => string;
  onAnswer: (answer: ChoiceAnswer) => void;
}) {
  const { t } = useTranslation("lorcana");
  // Cards the person placed, in the order they did; the rest go where the effect sends the remainder.
  const [placed, setPlaced] = useState<{ cardId: string; placeId: string }[]>([]);
  const [readId, setReadId] = useState<string | null>(null);
  const rest = looked.cardIds.filter((id) => !placed.some((other) => other.cardId === id));
  const restPlace = (id: string) => looked.places.find((place) => place.remainder && place.cardIds.includes(id))?.id;
  const inPlace = (placeId: string) => [
    ...placed.filter((other) => other.placeId === placeId).map((other) => other.cardId),
    ...rest.filter((id) => restPlace(id) === placeId),
  ];
  const put = (cardId: string, placeId: string) => {
    const place = looked.places.find((other) => other.id === placeId)!;
    const others = placed.filter((other) => other.cardId !== cardId);
    // A full place gives up its oldest card, which goes back to the rest.
    const there = others.filter((other) => other.placeId === placeId);
    const out = place.max !== null && there.length >= place.max ? there[0] : undefined;
    setPlaced([...others.filter((other) => other !== out), { cardId, placeId }]);
  };
  const ready = rest.every((id) => restPlace(id)) && looked.places.every((place) => inPlace(place.id).length >= Math.min(place.min, place.cardIds.length));
  const ordered = looked.places.some((place) => place.zone.startsWith("deck-") && inPlace(place.id).length > 1);

  return (
    <>
      <p className="font-semibold">{t("choice.look")}</p>
      <ul className="flex flex-col gap-2 [--m-card:3.5rem]">
        {looked.cardIds.map((id) => {
          const card = byId.get(id)!;
          return (
            <li key={id} className="flex items-center gap-2">
              <CardFace card={card} info={card.definitionId ? cards[card.definitionId] : undefined} selected={readId === id} onSelect={() => setReadId(readId === id ? null : id)} />
              <div role="group" aria-label={nameOf(id)} className="flex min-w-0 flex-1 flex-col gap-1">
                <span>{nameOf(id)}</span>
                {readId === id && <span className="whitespace-pre-line text-xs text-(--m-dim)">{cards[card.definitionId ?? ""]?.text}</span>}
                <span className="flex flex-wrap gap-1">
                  {looked.places.filter((place) => place.cardIds.includes(id)).map((place) => {
                    const there = inPlace(place.id);
                    const on = there.includes(id);
                    return (
                      <button key={place.id} type="button" aria-pressed={on} onClick={() => put(id, place.id)} className={`min-h-11 rounded border px-3 ${on ? "border-(--m-accent) bg-(--m-accent)/25 font-semibold" : "border-(--m-line)"}`}>
                        {t(`choice.place.${place.zone}`, { defaultValue: place.zone })}
                        {on && place.zone.startsWith("deck-") && there.length > 1 && ` ${there.indexOf(id) + 1}`}
                      </button>
                    );
                  })}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {ordered && <p className="text-xs text-(--m-dim)">{t("choice.order")}</p>}
      <button type="button" disabled={!ready} onClick={() => onAnswer({ places: looked.places.map(({ id }) => ({ id, cardIds: inPlace(id) })) })} className={`${primaryButton} sticky bottom-0 shrink-0`}>
        {t("choice.done")}
      </button>
    </>
  );
}
