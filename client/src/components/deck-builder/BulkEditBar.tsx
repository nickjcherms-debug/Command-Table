import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  DECK_LABEL_COLORS,
  normalizeCategoryName,
  type DeckLabelColor,
  type DefaultPrintingPolicy,
} from "../../services/deckOrganizer";
import type { FinishIntent } from "../../services/deckParser";
import { PrintingPolicyPicker } from "./PrintingPolicyPicker";

interface BulkEditBarProps {
  count: number;
  categories: readonly string[];
  busy: boolean;
  onSetCategory: (category: string, mode: "primary" | "add") => void;
  onClearCategories: () => void;
  onSetLabel: (color: DeckLabelColor | undefined) => void;
  onSetOwned: (owned: boolean) => void;
  onSetFinish: (finish: FinishIntent | undefined) => void;
  onApplyPrinting: (policy: DefaultPrintingPolicy) => void;
  onSelectAll: () => void;
  onClear: () => void;
}

/** Actions applied to every selected card at once. */
export function BulkEditBar({
  count,
  categories,
  busy,
  onSetCategory,
  onClearCategories,
  onSetLabel,
  onSetOwned,
  onSetFinish,
  onApplyPrinting,
  onSelectAll,
  onClear,
}: BulkEditBarProps) {
  const { t } = useTranslation("deck-builder");
  const id = useId();
  const [category, setCategory] = useState("");
  const categoryName = normalizeCategoryName(category);
  const control = "h-8 rounded-lg border border-white/12 bg-black/30 px-2 text-xs text-white disabled:opacity-40";
  const button = "h-8 rounded-lg border border-white/12 bg-white/8 px-2.5 text-xs text-white hover:bg-white/14 disabled:opacity-40";
  const none = count === 0 || busy;

  return (
    <div
      role="toolbar"
      aria-label={t("organizer.bulkToolbar")}
      className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-sky-400/25 bg-sky-950/40 px-3 py-2"
    >
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-sky-100" aria-live="polite">{t("organizer.selectedCount", { count })}</span>
        <button type="button" onClick={onSelectAll} className={button}>{t("organizer.selectAll")}</button>
        <button type="button" onClick={onClear} disabled={count === 0} className={button}>{t("organizer.clearSelection")}</button>
      </div>

      <form
        className="flex flex-wrap items-center gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (categoryName) onSetCategory(categoryName, "primary");
        }}
      >
        <label htmlFor={`${id}-category`} className="text-xs text-slate-300">{t("organizer.category")}</label>
        <input
          id={`${id}-category`}
          list={`${id}-categories`}
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          placeholder={t("organizer.categoryPlaceholder")}
          className={`${control} w-36`}
        />
        <datalist id={`${id}-categories`}>
          {categories.map((name) => <option key={name} value={name} />)}
        </datalist>
        <button type="submit" disabled={none || !categoryName} className={button}>{t("organizer.setPrimary")}</button>
        <button type="button" disabled={none || !categoryName} onClick={() => onSetCategory(categoryName, "add")} className={button}>
          {t("organizer.addToCategory")}
        </button>
        <button type="button" disabled={none} onClick={onClearCategories} className={button}>{t("organizer.clearCategories")}</button>
      </form>

      <div className="flex items-center gap-1.5">
        <label htmlFor={`${id}-label`} className="text-xs text-slate-300">{t("organizer.label")}</label>
        <select
          id={`${id}-label`}
          value=""
          disabled={none}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "") return;
            onSetLabel(value === "remove" ? undefined : value as DeckLabelColor);
          }}
          className={control}
        >
          <option value="">{t("organizer.choose")}</option>
          {DECK_LABEL_COLORS.map((color) => (
            <option key={color} value={color}>{t(`organizer.labelColor.${color}`)}</option>
          ))}
          <option value="remove">{t("organizer.removeLabel")}</option>
        </select>
      </div>

      <div className="flex items-center gap-1.5">
        <button type="button" disabled={none} onClick={() => onSetOwned(true)} className={button}>{t("organizer.markOwned")}</button>
        <button type="button" disabled={none} onClick={() => onSetOwned(false)} className={button}>{t("organizer.markNotOwned")}</button>
      </div>

      <div className="flex items-center gap-1.5">
        <label htmlFor={`${id}-finish`} className="text-xs text-slate-300">{t("organizer.finish")}</label>
        <select
          id={`${id}-finish`}
          value=""
          disabled={none}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "") return;
            onSetFinish(value === "nonfoil" ? undefined : value as FinishIntent);
          }}
          className={control}
        >
          <option value="">{t("organizer.choose")}</option>
          <option value="nonfoil">{t("finish.normal")}</option>
          <option value="foil">{t("card.finishFoil")}</option>
          <option value="etched">{t("card.finishEtched")}</option>
        </select>
      </div>

      <div className="flex items-center gap-1.5">
        <span className="text-xs text-slate-300">{t("organizer.printing")}</span>
        <PrintingPolicyPicker
          applyLabel={t("organizer.applyPrinting")}
          disabled={none}
          onApply={(policy) => { if (policy) onApplyPrinting(policy); }}
        />
      </div>
    </div>
  );
}
