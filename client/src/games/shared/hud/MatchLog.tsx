import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { EdgeDrawer } from "./MatchHud";

type Seat = "player_one" | "player_two";

/** One line of a match's log, in the engine's words. */
export interface LogLine {
  id: number | string;
  /** 0 for the setup before the first turn. */
  turn?: number;
  /** The player it is about. */
  seat?: Seat;
  /** `{player_one}` and `{player_two}` stand for the players' names. */
  text: string;
}

const SEAT_TOKEN = /\{(player_one|player_two)\}/g;

/** The match's log in a drawer on the right edge, newest at the bottom, under a heading per turn. */
export function MatchLog({ lines, names, seat }: { lines: readonly LogLine[]; names: Record<Seat, string>; seat: Seat }) {
  const { t } = useTranslation("game");
  return (
    <EdgeDrawer label={t("matchLog.title")} closeLabel={t("matchLog.close")} phoneTab="top">
      <LogLines lines={lines} names={names} seat={seat} />
    </EdgeDrawer>
  );
}

function LogLines({ lines, names, seat }: { lines: readonly LogLine[]; names: Record<Seat, string>; seat: Seat }) {
  const { t } = useTranslation("game");
  const box = useRef<HTMLDivElement>(null);
  const newest = lines.at(-1)?.id;
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [newest]);
  return (
    <div ref={box} role="log" aria-label={t("matchLog.title")} tabIndex={0} className="min-h-0 flex-1 overflow-y-auto text-sm leading-snug">
      {lines.length === 0 && <p className="text-white/70">{t("matchLog.empty")}</p>}
      {lines.map((line, i) => (
        <div key={line.id}>
          {line.turn !== undefined && line.turn > 0 && line.turn !== lines[i - 1]?.turn && (
            <h3 className="mb-1 mt-3 border-b border-white/20 pb-0.5 text-xs font-bold text-white/70">{t("matchLog.turn", { turn: line.turn })}</h3>
          )}
          <p className={`py-0.5 ${line.seat === undefined ? "text-white/85" : line.seat === seat ? "text-sky-200" : "text-rose-200"}`}>
            {line.text.replace(SEAT_TOKEN, (_, who: Seat) => names[who])}
          </p>
        </div>
      ))}
    </div>
  );
}
