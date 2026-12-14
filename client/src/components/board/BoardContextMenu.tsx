import { useTranslation } from "react-i18next";

import { ContextMenuItem as MenuItem, ContextMenuShell } from "./ContextMenuShell.tsx";

interface BoardContextMenuProps {
  x: number;
  y: number;
  onClose: () => void;
  onChangeBackground: () => void;
  onCustomizeLayout: () => void;
  onToggleGameLog: () => void;
  onToggleDebugLog: () => void;
  /** Open the "Report a card problem" picker. Rendered only when provided
   *  (live, participating games). */
  onReportCard?: () => void;
}

export function BoardContextMenu({
  x,
  y,
  onClose,
  onChangeBackground,
  onCustomizeLayout,
  onToggleGameLog,
  onToggleDebugLog,
  onReportCard,
}: BoardContextMenuProps) {
  const { t } = useTranslation("game");

  return (
    <ContextMenuShell x={x} y={y} onClose={onClose}>
      <MenuItem
        label={t("board.changeBackground")}
        onClick={() => {
          onChangeBackground();
          onClose();
        }}
      />
      <MenuItem
        label={t("board.customizeLayout")}
        shortcut="Ctrl+Shift+L"
        onClick={() => {
          onCustomizeLayout();
          onClose();
        }}
      />
      <MenuItem
        label={t("board.gameLog")}
        onClick={() => {
          onToggleGameLog();
          onClose();
        }}
      />
      <MenuItem
        label={t("board.debugLog")}
        shortcut="`"
        onClick={() => {
          onToggleDebugLog();
          onClose();
        }}
      />
      {onReportCard && (
        <MenuItem
          label={t("board.reportCard")}
          onClick={() => {
            onReportCard();
            onClose();
          }}
        />
      )}
    </ContextMenuShell>
  );
}
