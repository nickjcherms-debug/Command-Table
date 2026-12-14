import { useTranslation } from "react-i18next";

import type { DeckCardMeta } from "../../services/deckOrganizer";
import { LABEL_COLOR_CLASSES } from "./labelColors";

/** A card's label, owned mark and notes mark, for deck rows and tiles. */
export function CardMetaBadges({ meta }: { meta: DeckCardMeta | undefined }) {
  const { t } = useTranslation("deck-builder");
  if (!meta || (!meta.label && !meta.owned && !meta.notes)) return null;
  const labelText = meta.label && (meta.label.text || t(`organizer.labelColor.${meta.label.color}`));
  return (
    <span className="ml-1 inline-flex items-center gap-1 align-middle">
      {meta.label && (
        <span
          className={`max-w-[6rem] truncate rounded-full px-1.5 py-px text-[9px] font-semibold leading-tight ${LABEL_COLOR_CLASSES[meta.label.color]}`}
          title={t("organizer.labelTitle", { label: labelText })}
        >
          {labelText}
        </span>
      )}
      {meta.owned && (
        <span
          className="rounded-full bg-emerald-600 px-1 py-px text-[9px] font-bold leading-tight text-white"
          role="img"
          aria-label={t("organizer.owned")}
          title={t("organizer.owned")}
        >
          ✓
        </span>
      )}
      {meta.notes && (
        <span
          className="rounded-full bg-slate-600 px-1 py-px text-[9px] leading-tight text-white"
          role="img"
          aria-label={t("organizer.hasNotes")}
          title={meta.notes}
        >
          ✎
        </span>
      )}
    </span>
  );
}
