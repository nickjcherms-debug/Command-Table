import { useId, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useCardImage } from "../../hooks/useCardImage";
import {
  DECK_LABEL_COLORS,
  MAX_LABEL_LENGTH,
  MAX_NOTES_LENGTH,
  normalizeCategoryName,
  removeCategoryFromCard,
  setPrimaryCategory,
  type DeckCardMeta,
} from "../../services/deckOrganizer";
import type { ScryfallCard } from "../../services/scryfall";
import { ModalPanelShell } from "../ui/ModalPanelShell";
import { LABEL_COLOR_CLASSES } from "./labelColors";
import { printingLabel, useDeckEntryPrinting, type DeckCardTarget } from "./deckGrouping";

export interface CardDetailsModalProps {
  target: DeckCardTarget;
  card: ScryfallCard | undefined;
  meta: DeckCardMeta;
  /** The deck's categories, offered as suggestions. */
  categories: readonly string[];
  isMaybeboard: boolean;
  canIncrement: boolean;
  onIncrement: () => void;
  onDecrement: () => void;
  /** Moves every copy to the other section; absent for a commander. */
  onMoveAll?: () => void;
  onUpdateMeta: (update: (meta: DeckCardMeta) => DeckCardMeta) => void;
  onChangePrinting?: () => void;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | SVGElement | null>;
}

/** Archidekt-style card window: image, printing, quantity, categories, label, owned and notes. */
export function CardDetailsModal({
  target,
  card,
  meta,
  categories,
  isMaybeboard,
  canIncrement,
  onIncrement,
  onDecrement,
  onMoveAll,
  onUpdateMeta,
  onChangePrinting,
  onClose,
  returnFocusRef,
}: CardDetailsModalProps) {
  const { t } = useTranslation("deck-builder");
  const id = useId();
  const { entry, section } = target;
  const { scryfallId } = useDeckEntryPrinting(entry);
  const { src, advanceFailedSource } = useCardImage(entry.name, {
    size: "normal", sourcePrinting: entry.sourcePrinting, scryfallId,
  });
  const [newCategory, setNewCategory] = useState("");
  const printing = printingLabel(entry, new Set(), (key) => t(key), true);

  const addCategory = () => {
    const name = normalizeCategoryName(newCategory);
    if (!name) return;
    const existing = categories.find((category) => category.toLowerCase() === name.toLowerCase()) ?? name;
    onUpdateMeta((current) => current.categories.some((category) => category.toLowerCase() === existing.toLowerCase())
      ? current
      : { ...current, categories: [...current.categories, existing] });
    setNewCategory("");
  };
  const suggestions = categories.filter((category) =>
    !meta.categories.some((own) => own.toLowerCase() === category.toLowerCase()));
  const sectionName = section === "commander"
    ? t("stack.commanderBadge")
    : section === "main"
      ? t("stack.mainName")
      : isMaybeboard ? t("stack.maybeboardName") : t("stack.sideboardName");
  const moveTarget = section === "main"
    ? (isMaybeboard ? t("stack.maybeboardName") : t("stack.sideboardName"))
    : t("stack.mainName");

  return (
    <ModalPanelShell
      title={entry.name}
      subtitle={card ? `${card.type_line}${card.mana_cost ? ` · ${card.mana_cost}` : ""}` : undefined}
      eyebrow={t("organizer.cardDetails")}
      onClose={onClose}
      maxWidthClassName="lg:max-w-3xl"
      bodyClassName="flex flex-col gap-5 overflow-y-auto px-4 py-4 sm:flex-row lg:px-6"
      returnFocusRef={returnFocusRef}
    >
        <div className="flex shrink-0 flex-col items-center gap-2 sm:w-64">
          {src ? (
            <img
              src={src}
              alt={entry.name}
              onError={() => advanceFailedSource?.(src)}
              className="w-56 rounded-[14px] shadow-lg sm:w-64"
            />
          ) : (
            <div className="aspect-[63/88] w-56 animate-pulse rounded-[14px] bg-slate-800 sm:w-64" aria-hidden="true" />
          )}
          {printing && <div className="text-xs text-slate-400">{printing}</div>}
          {onChangePrinting && (
            <button
              type="button"
              onClick={onChangePrinting}
              className="w-full rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-sm text-sky-100 hover:bg-sky-500/25"
            >
              {t("organizer.changePrinting")}
            </button>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="text-xs text-slate-400">{t("organizer.inSection", { section: sectionName })}</div>

          {section !== "commander" && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs uppercase tracking-wider text-slate-400">{t("organizer.quantity")}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onDecrement}
                  aria-label={t("card.removeOne", { name: entry.name })}
                  className="h-9 w-9 rounded-lg border border-white/10 bg-black/25 text-lg text-red-300 hover:bg-red-500/20"
                >
                  −
                </button>
                <span className="w-8 text-center text-base font-semibold text-white" aria-live="polite">{entry.count}</span>
                <button
                  type="button"
                  onClick={onIncrement}
                  disabled={!canIncrement}
                  aria-label={canIncrement ? t("card.addOne", { name: entry.name }) : t("card.copyLimit", { name: entry.name })}
                  className="h-9 w-9 rounded-lg border border-white/10 bg-black/25 text-lg text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40"
                >
                  +
                </button>
              </div>
              {onMoveAll && (
                <button
                  type="button"
                  onClick={onMoveAll}
                  className="h-9 rounded-lg border border-white/10 bg-black/25 px-3 text-sm text-sky-200 hover:bg-sky-500/20"
                >
                  {t("organizer.moveAllTo", { target: moveTarget })}
                </button>
              )}
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="text-xs uppercase tracking-wider text-slate-400">{t("organizer.categories")}</legend>
            {meta.categories.length === 0 ? (
              <p className="text-xs text-slate-500">{t("organizer.noCategories")}</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {meta.categories.map((category, index) => (
                  <li key={category} className="flex items-center gap-1 rounded-full border border-white/12 bg-black/30 py-0.5 pl-2.5 pr-1 text-xs text-white">
                    <span>{category}</span>
                    {index === 0 ? (
                      <span className="rounded-full bg-amber-400/20 px-1.5 text-[10px] text-amber-200">{t("organizer.primary")}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onUpdateMeta((current) => setPrimaryCategory(current, category))}
                        className="rounded-full px-1.5 text-[10px] text-slate-300 hover:bg-white/10"
                      >
                        {t("organizer.makePrimary")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onUpdateMeta((current) => removeCategoryFromCard(current, category))}
                      aria-label={t("organizer.removeCategory", { category })}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-slate-300 hover:bg-red-500/30 hover:text-white"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="flex flex-wrap gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                addCategory();
              }}
            >
              <label htmlFor={`${id}-category`} className="sr-only">{t("organizer.addCategory")}</label>
              <input
                id={`${id}-category`}
                list={`${id}-categories`}
                value={newCategory}
                onChange={(event) => setNewCategory(event.target.value)}
                placeholder={t("organizer.categoryPlaceholder")}
                className="h-9 min-w-0 flex-1 rounded-lg border border-white/12 bg-black/30 px-2 text-sm text-white placeholder-slate-500"
              />
              <datalist id={`${id}-categories`}>
                {suggestions.map((category) => <option key={category} value={category} />)}
              </datalist>
              <button
                type="submit"
                disabled={!normalizeCategoryName(newCategory)}
                className="h-9 rounded-lg border border-white/12 bg-white/8 px-3 text-sm text-white hover:bg-white/14 disabled:opacity-40"
              >
                {t("organizer.add")}
              </button>
            </form>
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {suggestions.slice(0, 12).map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => onUpdateMeta((current) => ({ ...current, categories: [...current.categories, category] }))}
                    className="rounded-full border border-dashed border-white/15 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-white/8"
                  >
                    + {category}
                  </button>
                ))}
              </div>
            )}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-xs uppercase tracking-wider text-slate-400">{t("organizer.label")}</legend>
            <div className="flex flex-wrap items-center gap-1.5">
              {DECK_LABEL_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-pressed={meta.label?.color === color}
                  aria-label={t(`organizer.labelColor.${color}`)}
                  title={t(`organizer.labelColor.${color}`)}
                  onClick={() => onUpdateMeta((current) => ({ ...current, label: { color, text: current.label?.text ?? "" } }))}
                  className={`h-7 w-7 rounded-full ${LABEL_COLOR_CLASSES[color]} ${meta.label?.color === color ? "ring-2 ring-white ring-offset-2 ring-offset-[#1b1229]" : "opacity-70 hover:opacity-100"}`}
                />
              ))}
              {meta.label && (
                <button
                  type="button"
                  onClick={() => onUpdateMeta(({ label: _label, ...current }) => current)}
                  className="h-7 rounded-lg px-2 text-xs text-slate-300 hover:bg-white/8"
                >
                  {t("organizer.removeLabel")}
                </button>
              )}
            </div>
            {meta.label && (
              <>
                <label htmlFor={`${id}-label`} className="sr-only">{t("organizer.labelText")}</label>
                <input
                  id={`${id}-label`}
                  value={meta.label.text}
                  maxLength={MAX_LABEL_LENGTH}
                  onChange={(event) => {
                    const text = event.target.value;
                    onUpdateMeta((current) => current.label ? { ...current, label: { ...current.label, text } } : current);
                  }}
                  placeholder={t("organizer.labelPlaceholder")}
                  className="h-9 w-full rounded-lg border border-white/12 bg-black/30 px-2 text-sm text-white placeholder-slate-500"
                />
              </>
            )}
          </fieldset>

          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={meta.owned === true}
              onChange={(event) => {
                const owned = event.target.checked;
                onUpdateMeta((current) => ({ ...current, owned }));
              }}
              className="h-5 w-5 accent-emerald-500"
            />
            {t("organizer.ownedCheckbox")}
          </label>

          <div className="space-y-1">
            <label htmlFor={`${id}-notes`} className="text-xs uppercase tracking-wider text-slate-400">{t("organizer.notes")}</label>
            <textarea
              id={`${id}-notes`}
              value={meta.notes ?? ""}
              maxLength={MAX_NOTES_LENGTH}
              rows={3}
              onChange={(event) => {
                const notes = event.target.value;
                onUpdateMeta((current) => ({ ...current, notes }));
              }}
              placeholder={t("organizer.notesPlaceholder")}
              className="w-full rounded-lg border border-white/12 bg-black/30 px-2 py-1.5 text-sm text-white placeholder-slate-500"
            />
          </div>
        </div>
    </ModalPanelShell>
  );
}
