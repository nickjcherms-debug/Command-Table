import { useState } from "react";
import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";

import {
  type CardReportContext,
  type CardReportStatus,
  useCardReport,
} from "../../hooks/useCardReport.ts";
import { REPORT_NOTE_MAX } from "../../services/members/cardReports.ts";

// Re-exported for back-compat with existing importers (CardPreview.tsx). The
// type's single source of truth is the hook module.
export type { CardReportContext };

/** The button's label per status. */
const STATUS_LABEL_KEY = {
  idle: "preview.report",
  sending: "preview.reportSending",
  sent: "preview.reported",
  notSent: "preview.reportNotSent",
} as const satisfies Record<CardReportStatus, ParseKeys<"game">>;

/** The button's text color per status; the surface supplies everything else. */
const STATUS_COLOR_CLASS = {
  idle: "text-indigo-300 hover:text-indigo-200",
  sending: "text-indigo-300",
  sent: "text-emerald-400",
  notSent: "text-amber-300 hover:text-amber-200",
} as const satisfies Record<CardReportStatus, string>;

interface ReportCardButtonProps extends CardReportContext {
  /** The hosting surface's shape (size, padding, border), without a text
   *  color: a text link in the desktop parsed-abilities panel, a pill in the
   *  mobile preview's action strip. */
  className: string;
}

/**
 * "Report this card": the first click opens a short, optional "what went
 * wrong?" note, Send files the report (see {@link useCardReport}). A failed
 * send reads "Not sent" and stays tappable.
 */
export function ReportCardButton({ className, ...context }: ReportCardButtonProps) {
  const { t } = useTranslation("game");
  const { status, report } = useCardReport(context);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState("");

  if (writing && status !== "sent") {
    return (
      <form
        className="pointer-events-auto flex w-full flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          report(note);
          setWriting(false);
        }}
      >
        <textarea
          autoFocus
          value={note}
          maxLength={REPORT_NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
          aria-label={t("preview.reportNoteLabel")}
          placeholder={t("preview.reportNotePlaceholder")}
          rows={3}
          className="w-full resize-none rounded border border-white/15 bg-black/60 p-1.5 text-xs text-white placeholder:text-slate-500"
        />
        <div className="flex gap-2">
          <button type="submit" className={`${className} text-indigo-300 hover:text-indigo-200`}>
            {t("preview.reportSend")}
          </button>
          <button
            type="button"
            onClick={() => setWriting(false)}
            className={`${className} text-slate-400 hover:text-slate-200`}
          >
            {t("preview.reportCancel")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setWriting(true)}
      disabled={status === "sent" || status === "sending"}
      className={`pointer-events-auto ${className} ${STATUS_COLOR_CLASS[status]}`}
    >
      {t(STATUS_LABEL_KEY[status])}
    </button>
  );
}
