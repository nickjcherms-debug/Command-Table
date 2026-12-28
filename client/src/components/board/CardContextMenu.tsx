import { useTranslation } from "react-i18next";

import type { ObjectId } from "../../adapter/types.ts";
import { useUiStore } from "../../stores/uiStore.ts";
import { ContextMenuDivider, ContextMenuItem, ContextMenuShell } from "./ContextMenuShell.tsx";

/**
 * Right-click menu on a card the viewer can see: look at it (the sticky card
 * preview) or report a problem with it (the report dialog, opened on that
 * card). The caller decides which cards get it.
 */
export function CardContextMenu({
  objectId,
  x,
  y,
  onClose,
}: {
  objectId: ObjectId;
  x: number;
  y: number;
  onClose: () => void;
}) {
  const { t } = useTranslation("game");

  return (
    <ContextMenuShell x={x} y={y} onClose={onClose} label={t("cardMenu.label")}>
      <ContextMenuItem
        label={t("cardMenu.look")}
        icon={<LookIcon />}
        onClick={() => {
          onClose();
          useUiStore.getState().inspectObjectSticky(objectId, undefined, "cursor");
        }}
      />
      <ContextMenuDivider />
      <ContextMenuItem
        label={t("cardMenu.report")}
        icon={<FlagIcon />}
        emphasis
        onClick={() => {
          onClose();
          useUiStore.getState().openCardReportDialog(objectId);
        }}
      />
    </ContextMenuShell>
  );
}

function LookIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" className="h-4 w-4 shrink-0 text-slate-400">
      <circle cx="9" cy="9" r="5.5" />
      <path d="M17 17l-4-4" />
    </svg>
  );
}

function FlagIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0 text-ember">
      <path d="M5 3v14" />
      <path d="M5 4h9l-1.5 3L14 10H5" />
    </svg>
  );
}
