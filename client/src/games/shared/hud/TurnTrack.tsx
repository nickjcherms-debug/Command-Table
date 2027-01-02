import { useTranslation } from "react-i18next";

/**
 * The turn's phases in order with the current one lit, as Magic's strip shows
 * them. `current` is the engine's own phase name: one that is not in `phases`
 * (setup, game over) shows on its own. Narrow screens keep the current name and
 * a dot for each of the others.
 */
export function TurnTrack({ phases, current, label, detail }: { phases: readonly string[]; current: string; label: (phase: string) => string; detail?: string }) {
  const { t } = useTranslation("game");
  if (!current) return null;
  const shown = phases.includes(current) ? phases : [current];
  return (
    <ol aria-label={t("turnTrack.label")} className="flex items-center gap-1 text-xs">
      {shown.map((phase) =>
        phase === current ? (
          <li key={phase} aria-current="step" className="whitespace-nowrap rounded-full bg-(--m-chip) px-2 py-0.5 font-bold text-(--m-chip-ink) ring-1 ring-current">
            {[label(phase), detail].filter(Boolean).join(" · ")}
          </li>
        ) : (
          <li key={phase} className="whitespace-nowrap opacity-75 max-lg:size-1.5 max-lg:rounded-full max-lg:bg-current lg:px-1">
            <span className="max-lg:sr-only">{label(phase)}</span>
          </li>
        ),
      )}
    </ol>
  );
}
