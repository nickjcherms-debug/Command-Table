import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ModalPanelShell } from "../../../components/ui/ModalPanelShell";
import { REPORT_NOTE_MAX, submitCardReport, type CardReportGame } from "../../../services/members/cardReports";

/** A card a game can report: its id in that game's card data, name and printed text. */
export interface ReportableCard {
  id: string;
  name: string;
  text: string | null;
}

type Status = "idle" | "sending" | "sent" | "notSent";

/**
 * "Report a card" for the games other than Magic: pick one of the cards seen in
 * this match, say what went wrong, and the report goes to the same queue as
 * Magic's, carrying the card's own text for the nightly check (Magic's comes
 * from Scryfall). Filing needs a signed-in member; otherwise it reads Not sent.
 */
export function GameReportButton({
  game,
  cards,
  log = "",
  className = "",
}: {
  game: Exclude<CardReportGame, "mtg">;
  cards: ReportableCard[];
  /** The latest game log lines, for the fixer to replay what happened. */
  log?: string;
  className?: string;
}) {
  const { t } = useTranslation("game");
  const [open, setOpen] = useState(false);
  const [cardId, setCardId] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const sorted = [...cards].sort((a, b) => a.name.localeCompare(b.name));
  const chosen = sorted.find((card) => card.id === cardId) ?? sorted[0];

  const send = async () => {
    if (!chosen) return;
    setStatus("sending");
    const ok = await submitCardReport({
      game,
      oracleId: chosen.id,
      faceName: "",
      name: chosen.name,
      cardText: chosen.text ?? "",
      source: "game",
      zone: null,
      turn: null,
      gameMode: null,
      supported: null,
      total: null,
      note,
      log,
    });
    setStatus(ok ? "sent" : "notSent");
  };

  const close = () => {
    setOpen(false);
    if (status === "sent") {
      setStatus("idle");
      setNote("");
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={cards.length === 0}
        onClick={() => setOpen(true)}
        className={`min-h-11 rounded-lg border border-current/40 px-3 text-sm disabled:opacity-40 ${className}`}
      >
        {t("preview.reportACard")}
      </button>
      <ModalPanelShell open={open} title={t("preview.reportACard")} onClose={close} maxWidthClassName="max-w-md">
        <form
          className="flex flex-col gap-3 p-5 text-parchment"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-semibold text-rune">
            {t("preview.reportWhichCard")}
            <select
              value={chosen?.id ?? ""}
              onChange={(event) => setCardId(event.target.value)}
              disabled={status === "sending" || status === "sent"}
              className="min-h-11 rounded-lg border border-rampart-edge bg-abyss/60 px-3 text-sm text-parchment"
            >
              {sorted.map((card) => (
                <option key={card.id} value={card.id}>{card.name}</option>
              ))}
            </select>
          </label>
          {chosen?.text && <p className="whitespace-pre-line rounded-lg border border-rampart-edge bg-abyss/40 p-3 text-xs text-rune">{chosen.text}</p>}
          <label className="flex flex-col gap-1 text-sm font-semibold text-rune">
            {t("preview.reportNoteLabel")}
            <textarea
              value={note}
              maxLength={REPORT_NOTE_MAX}
              rows={3}
              placeholder={t("preview.reportNotePlaceholder")}
              onChange={(event) => setNote(event.target.value)}
              disabled={status === "sending" || status === "sent"}
              className="rounded-lg border border-rampart-edge bg-abyss/60 p-2 text-sm text-parchment"
            />
          </label>
          <div className="flex items-center justify-end gap-3">
            <span role="status" className={`text-sm ${status === "sent" ? "text-emerald-400" : "text-amber-300"}`}>
              {status === "sent" ? t("preview.reported") : status === "notSent" ? t("preview.reportNotSent") : status === "sending" ? t("preview.reportSending") : ""}
            </span>
            {status === "sent" ? (
              <button type="button" onClick={close} className="min-h-11 rounded-lg border border-ember/50 px-4 text-sm font-semibold text-ember-text">
                {t("preview.reportCancel")}
              </button>
            ) : (
              <button type="submit" disabled={status === "sending" || !chosen} className="min-h-11 rounded-lg bg-ember px-4 text-sm font-bold text-abyss disabled:opacity-50">
                {t("preview.reportSend")}
              </button>
            )}
          </div>
        </form>
      </ModalPanelShell>
    </>
  );
}
