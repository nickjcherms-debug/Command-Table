import { useMemo, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import type { ActionView, CardInfo, CardView, ChoiceAnswer, Seat, SeatView } from "../engine/types";
import { MatchEffects } from "../../shared/hud/MatchEffects";
import { MatchLog } from "../../shared/hud/MatchLog";
import { TurnTrack } from "../../shared/hud/TurnTrack";
import { useHubTableLayout } from "../../shared/useHubTableLayout";
import { actionLabel } from "./actionLabel";
import { LorcanaArcanaTable } from "./LorcanaArcanaTable";
import { ChoiceSheet } from "./ChoiceSheet";
import { PlayerHud, Row } from "./tableParts";
import { OpeningHand } from "./OpeningHand";
import { cardName, NONE, PENDING_FAMILIES, PHASES } from "./tableShared";
import { useChoice } from "./useChoice";

export interface LorcanaTableProps {
  view: SeatView;
  names: Record<Seat, string>;
  cards: Record<string, CardInfo>;
  rejection: string | null;
  onAct: (index: number) => void;
  /** The mulligan: the cards to put back, none to keep the hand. */
  onAlterHand: (cardIds: string[]) => void;
  /** Answers what an effect asks. */
  onChoose: (choiceId: string, answer: ChoiceAnswer) => void;
  onPass: () => void;
  onConcede: () => void;
}

/** The shared buttons read the match scenes' colors; this table has its own. */
/** The theme colors the shared turn track and portraits read, outside a MatchScene. */
const CLASSIC_COLORS = { "--m-chip": "#0d173a", "--m-chip-ink": "#f3d993", "--m-line": "#e8c46a66" } as CSSProperties;
const CHOICE_COLORS = { "--m-accent": "#e8c46a", "--m-on-accent": "#0d173a", "--m-line": "#e8c46a66", "--m-panel": "#0d173a", "--m-ink": "#f4ecd6", "--m-dim": "#f4ecd6cc" } as CSSProperties;

/** The table in the layout chosen in settings: Arcana (Inkwell Dock) or the original. */
export function LorcanaTable(props: LorcanaTableProps) {
  const { arcana, toggle } = useHubTableLayout();
  return arcana ? <LorcanaArcanaTable {...props} onToggleLayout={toggle} /> : <LorcanaClassicTable {...props} onToggleLayout={toggle} />;
}

function LorcanaClassicTable({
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
  const [confirmingConcede, setConfirmingConcede] = useState(false);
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
  // Pending choices (who goes first, effects) always show; card moves show for the picked card.
  const loose = actions.filter((action) => PENDING_FAMILIES.has(action.family));
  const forSelected = selectedId ? actions.filter((action) => action.cardId === selectedId) : [];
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

  const ringed = choice ? asked.picks : selectedId ? [selectedId] : [];
  const pickable = new Set([...asked.picks, ...asked.nextIds].filter(asked.canToggle));

  const status = view.winner
    ? t(view.winner === me ? "status.won" : "status.lost")
    : view.actor === me
      ? t("status.yourDecision")
      : t("status.waiting", { name: view.actor ? names[view.actor] : names[other] });

  return (
    <div style={CLASSIC_COLORS} className="relative mx-auto flex max-w-6xl flex-col gap-2 px-2 py-3 sm:px-4">
      <PlayerHud player={them} name={names[other]} mine={false} active={view.turnSeat === other} deciding={view.actor === other} />
      <Row label={t("zone.theirPlay")} cards={them.play} cardsInfo={cards} actionableIds={choice ? pickable : NONE} pickedIds={ringed} onSelect={select} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#e8c46a]/25 py-2 text-sm">
        <span>{t("status.turn", { turn: view.turn, name: view.turnSeat ? names[view.turnSeat] : "—" })}</span>
        <TurnTrack phases={PHASES} current={view.phase ?? ""} label={(phase) => t(`phase.${phase}`, { defaultValue: phase })} />
        <strong role="status" className="text-[#f3d993]">{status}</strong>
        <span className="flex gap-2">
          {view.canPassTurn && !view.winner && (
            <button type="button" onClick={onPass} className="min-h-11 rounded border border-[#e8c46a] px-4 font-semibold text-[#f3d993] hover:bg-[#e8c46a]/15">
              {t("action.endTurn")}
            </button>
          )}
          {!view.winner && (
            <button
              type="button"
              onClick={() => (confirmingConcede ? onConcede() : setConfirmingConcede(true))}
              onBlur={() => setConfirmingConcede(false)}
              className={`min-h-11 rounded px-3 ${confirmingConcede ? "bg-red-800 text-white" : "text-[#f4ecd6]/70 hover:text-white"}`}
            >
              {t(confirmingConcede ? "action.confirmConcede" : "action.concede")}
            </button>
          )}
          <button type="button" onClick={onToggleLayout} className="min-h-11 rounded px-3 text-[#f4ecd6]/70 hover:text-white">
            {t("layout.arcana")}
          </button>
        </span>
      </div>

      {rejection && <p role="alert" className="rounded bg-red-900/60 px-3 py-2 text-sm">{t("status.rejected", { reason: rejection })}</p>}

      <Row label={t("zone.yourPlay")} cards={you.play} cardsInfo={cards} actionableIds={choice ? pickable : actionableIds} pickedIds={ringed} onSelect={select} />
      <PlayerHud player={you} name={names[me]} mine active={view.turnSeat === me} deciding={view.actor === me} />
      {mulligan ? (
        <OpeningHand key={me} cards={you.hand} cardsInfo={cards} onInspect={setSelectedId} onConfirm={onAlterHand} />
      ) : (
        <Row label={t("zone.yourHand")} cards={you.hand} cardsInfo={cards} actionableIds={choice ? pickable : actionableIds} pickedIds={ringed} onSelect={select} />
      )}

      {choiceSheet && <div style={CHOICE_COLORS} className="rounded-lg border border-[#e8c46a]/40 bg-[#0d173a] p-3">{choiceSheet}</div>}

      {(forSelected.length > 0 || loose.length > 0 || selectedInfo) && (
        <div className="grid gap-3 rounded-lg border border-[#e8c46a]/40 bg-[#0d173a] p-3 md:grid-cols-[1fr_2fr]">
          {selectedInfo ? (
            <div className="text-sm">
              <h2 className="font-['Cormorant_Garamond'] text-lg font-semibold italic text-[#f3d993]">{cardName(selectedInfo, "")}</h2>
              <p className="text-[#f4ecd6]/80">
                {t("card.summary", { cost: selectedInfo.cost, type: selectedInfo.cardType, ink: selectedInfo.inkType.join("/") })}
                {selectedInfo.cardType.toLowerCase() === "character" && selectedCard?.strength !== undefined && ` · ${t("card.stats", { strength: selectedCard.strength, willpower: selectedCard.willpower ?? 0, lore: selectedCard.lore ?? 0 })}`}
              </p>
              {selectedInfo.text && <p className="mt-1 whitespace-pre-line">{selectedInfo.text}</p>}
            </div>
          ) : (
            <p className="text-sm text-[#f4ecd6]/70">{t("action.pickCard")}</p>
          )}
          <ul className="flex flex-col gap-1.5">
            {[...forSelected, ...loose.filter((action) => !forSelected.includes(action))].map((action) => (
              <li key={action.index}>
                <button
                  type="button"
                  onClick={() => run(action)}
                  className="min-h-11 w-full rounded border border-[#e8c46a]/50 px-3 py-1.5 text-left text-sm hover:bg-[#e8c46a]/15"
                >
                  {actionLabel(t, action, me, nameOf)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="text-sm text-[#f4ecd6]/80">
        <summary className="cursor-pointer py-2">{t("zone.discards")}</summary>
        <Row label={t("zone.yourDiscard")} cards={you.discard} cardsInfo={cards} actionableIds={NONE} pickedIds={ringed} onSelect={select} size="sm" />
        <Row label={t("zone.theirDiscard")} cards={them.discard} cardsInfo={cards} actionableIds={NONE} pickedIds={ringed} onSelect={select} size="sm" />
      </details>
      <MatchEffects moment={view} cues={view.cues} seat={me} names={names} turnSeat={view.turnSeat} winner={view.winner} />
      <MatchLog lines={view.log} names={names} seat={me} />
    </div>
  );
}
