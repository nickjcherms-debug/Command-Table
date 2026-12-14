import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type { DefaultPrintingPolicy } from "../../services/deckOrganizer";

type Choice = "none" | DefaultPrintingPolicy["kind"];

interface PrintingPolicyPickerProps {
  value?: DefaultPrintingPolicy;
  /** Offers "No default" (clears the policy). */
  allowNone?: boolean;
  applyLabel: string;
  onApply: (policy: DefaultPrintingPolicy | undefined) => void;
  disabled?: boolean;
}

/** Newest / oldest / a named set: picks the printing rule to apply. */
export function PrintingPolicyPicker({ value, allowNone = false, applyLabel, onApply, disabled }: PrintingPolicyPickerProps) {
  const { t } = useTranslation("deck-builder");
  const id = useId();
  const [choice, setChoice] = useState<Choice>(value?.kind ?? (allowNone ? "none" : "newest"));
  const [setCode, setSetCode] = useState(value?.kind === "set" ? value.setCode.toUpperCase() : "");
  const trimmedSet = setCode.trim().toLowerCase();
  const setValid = /^[a-z0-9]{2,8}$/.test(trimmedSet);
  const policy: DefaultPrintingPolicy | undefined = choice === "none"
    ? undefined
    : choice === "set" ? { kind: "set", setCode: trimmedSet } : { kind: choice };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <label htmlFor={`${id}-kind`} className="sr-only">{t("organizer.printingRule")}</label>
      <select
        id={`${id}-kind`}
        value={choice}
        disabled={disabled}
        onChange={(event) => setChoice(event.target.value as Choice)}
        className="h-8 rounded-lg border border-white/12 bg-black/30 px-2 text-xs text-white"
      >
        {allowNone && <option value="none">{t("organizer.printingNone")}</option>}
        <option value="newest">{t("organizer.printingNewest")}</option>
        <option value="oldest">{t("organizer.printingOldest")}</option>
        <option value="set">{t("organizer.printingSet")}</option>
      </select>
      {choice === "set" && (
        <>
          <label htmlFor={`${id}-set`} className="sr-only">{t("organizer.setCode")}</label>
          <input
            id={`${id}-set`}
            value={setCode}
            disabled={disabled}
            onChange={(event) => setSetCode(event.target.value)}
            placeholder={t("organizer.setCodePlaceholder")}
            maxLength={8}
            className="h-8 w-20 rounded-lg border border-white/12 bg-black/30 px-2 text-xs uppercase text-white placeholder-slate-500"
          />
        </>
      )}
      <button
        type="button"
        disabled={disabled || (choice === "set" && !setValid)}
        onClick={() => onApply(policy)}
        className="h-8 rounded-lg border border-sky-400/40 bg-sky-500/20 px-3 text-xs font-medium text-sky-100 hover:bg-sky-500/30 disabled:opacity-40"
      >
        {applyLabel}
      </button>
    </div>
  );
}
