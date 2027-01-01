import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { audioManager } from "../../../audio/AudioManager";
import { FloatingNumber } from "../../../components/animation/FloatingNumber";
import { usePreferencesStore } from "../../../stores/preferencesStore";
import { playCues, type Cue } from "./cues";

const FLIGHT_MS = 320;
const BANNER_MS = 1300;
/** A card that moved less than this stays put: the layout shifted, the card didn't go anywhere. */
const FLIGHT_MIN_PX = 24;
const NUMBER_COLORS = { damage: "#ff7a70", heal: "#7ee2a0", score: "var(--m-accent, #f3d993)" } as const;

interface Spot {
  element: HTMLElement;
  /** The card's middle, from the table's top left corner. */
  x: number;
  y: number;
}

interface Floating {
  key: number;
  value: number;
  color: string;
  position: { x: number; y: number };
}

/** Where every card on the table is. A card inside a dialog is a second picture of one that lies elsewhere. */
function measure(table: HTMLElement): Map<string, Spot> {
  const origin = table.getBoundingClientRect();
  const spots = new Map<string, Spot>();
  for (const element of table.querySelectorAll<HTMLElement>("[data-card-id]")) {
    const id = element.dataset.cardId!;
    if (spots.has(id) || element.closest('[role="dialog"]')) continue;
    const box = element.getBoundingClientRect();
    if (box.width === 0) continue; // in a folded panel
    spots.set(id, { element, x: box.left + box.width / 2 - origin.left, y: box.top + box.height / 2 - origin.top });
  }
  return spots;
}

/** A picture of a card that lies over the table and can't be pressed or read out. */
function ghostOf(element: HTMLElement, at: { x: number; y: number }, width: number, height: number): HTMLElement {
  const ghost = element.cloneNode(true) as HTMLElement;
  for (const node of [ghost, ...ghost.querySelectorAll<HTMLElement>("*")]) {
    for (const name of ["id", "data-card-id", "data-lens-name", "data-lens-text"]) node.removeAttribute(name);
  }
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  Object.assign(ghost.style, { position: "absolute", left: `${at.x - width / 2}px`, top: `${at.y - height / 2}px`, width: `${width}px`, height: `${height}px`, margin: "0", pointerEvents: "none" });
  return ghost;
}

/** Runs `frames` on `ghost` over the table, then removes it. */
function playGhost(layer: HTMLElement, ghost: HTMLElement, frames: Keyframe[], duration: number) {
  layer.append(ghost);
  const run = ghost.animate(frames, { duration, easing: "ease-in-out", fill: "forwards" });
  run.onfinish = run.oncancel = () => ghost.remove();
}

/**
 * A match's sounds and motion, from what the engine says happened (`cues`) and
 * where the cards are (`data-card-id`) and the players (`data-hud-seat`): cards
 * fly between zones, damage and gains float up, a banner names whose turn
 * begins, the match ends on a fanfare. Goes inside the table; draws over it and
 * never takes a press. Follows the site's sound, speed and effects settings and
 * the system's reduced motion.
 */
export function MatchEffects({ moment, cues, seat, names, turnSeat, winner }: {
  /** The engine's state these props came from: cards fly when it changes, not when a player looks around. */
  moment: unknown;
  cues: readonly Cue[];
  seat: string;
  names: Readonly<Record<string, string>>;
  /** Whose turn it is, in games where players take whole turns. */
  turnSeat?: string | null;
  winner?: string | null;
}) {
  const { t } = useTranslation("game");
  const speed = usePreferencesStore((state) => state.animationSpeedMultiplier);
  const quality = usePreferencesStore((state) => state.vfxQuality);
  const still = (useReducedMotion() ?? false) || speed === 0;
  const layer = useRef<HTMLDivElement>(null);
  const spots = useRef(new Map<string, Spot>());
  // What was already on the table when this seat sat down isn't news.
  const seen = useRef<{ seat: string; moment: unknown; cue: number } | null>(null);
  const nextKey = useRef(0);
  const [numbers, setNumbers] = useState<Floating[]>([]);
  const [banner, setBanner] = useState<string | null>(null);

  useLayoutEffect(() => {
    const table = layer.current?.parentElement;
    if (!layer.current || !table) return;
    const before = spots.current;
    const now = measure(table);
    spots.current = now;
    const latest = cues.at(-1)?.id ?? -1;
    const last = seen.current;
    seen.current = { seat, moment, cue: latest };
    // A lower id is another match.
    if (!last || last.seat !== seat || latest < last.cue) return;
    if (last.moment === moment) return;
    const fresh = cues.filter((cue) => cue.id > last.cue);
    playCues(fresh);
    if (still || typeof Element.prototype.animate !== "function") return;

    if (quality !== "minimal") {
      const flight = FLIGHT_MS * speed;
      for (const [id, spot] of now) {
        const from = before.get(id);
        if (!from) {
          spot.element.animate([{ opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1 }], { duration: flight, easing: "ease-out" });
          continue;
        }
        // The same element is the same place in the same zone; a new one is a move.
        const { element } = spot;
        if (from.element === element || Math.hypot(spot.x - from.x, spot.y - from.y) < FLIGHT_MIN_PX) continue;
        const ghost = ghostOf(element, spot, element.offsetWidth, element.offsetHeight);
        playGhost(layer.current, ghost, [{ translate: `${from.x - spot.x}px ${from.y - spot.y}px` }, { translate: "0 0" }], flight);
        element.animate([{ opacity: 0 }, { opacity: 0 }], { duration: flight });
      }
      for (const cue of fresh) {
        if (!cue.cardId) continue;
        const there = now.get(cue.cardId);
        const gone = before.get(cue.cardId);
        if (cue.kind === "attack" || cue.kind === "block" || cue.kind === "ability" || cue.kind === "damage") {
          there?.element.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.9)" }, { filter: "brightness(1)" }], { duration: 450 * speed });
        } else if (cue.kind === "destroy" && gone && !there) {
          // It left the table: show it go. offsetWidth reads 0 once React has removed the element.
          const size = [...now.values()][0]?.element;
          if (!size) continue;
          playGhost(layer.current, ghostOf(gone.element, gone, size.offsetWidth, size.offsetHeight), [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.7 }], flight * 1.5);
        }
      }
    }

    const origin = table.getBoundingClientRect();
    const stacked = new Map<string, number>();
    const added = fresh.flatMap((cue): Floating[] => {
      if (cue.kind !== "damage" && cue.kind !== "heal" && cue.kind !== "score") return [];
      if (!cue.amount) return [];
      const spot = cue.cardId ? (now.get(cue.cardId) ?? before.get(cue.cardId)) : undefined;
      const hud = !spot && cue.seat ? table.querySelector(`[data-hud-seat="${cue.seat}"]`)?.getBoundingClientRect() : undefined;
      if (!spot && !hud) return [];
      const at = spot ? { x: spot.x + origin.left, y: spot.y + origin.top } : { x: hud!.left + hud!.width / 2, y: hud!.top + hud!.height / 2 };
      // Two hits on one card show side by side.
      const place = cue.cardId ?? cue.seat!;
      const n = stacked.get(place) ?? 0;
      stacked.set(place, n + 1);
      return [{ key: nextKey.current++, value: cue.kind === "damage" ? -cue.amount : cue.amount, color: NUMBER_COLORS[cue.kind], position: { x: at.x - 12 + n * 30, y: at.y - 16 } }];
    });
    if (added.length > 0) setNumbers((shown) => [...shown, ...added]);
  });

  const lastTurn = useRef(turnSeat);
  useEffect(() => {
    if (lastTurn.current === turnSeat) return;
    lastTurn.current = turnSeat;
    if (turnSeat && !winner && speed > 0) setBanner(turnSeat);
  }, [turnSeat, winner, speed]);
  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), BANNER_MS * speed);
    return () => clearTimeout(timer);
  }, [banner, speed]);

  const lastWinner = useRef(winner);
  useEffect(() => {
    if (lastWinner.current === winner) return;
    lastWinner.current = winner;
    if (winner) audioManager.playStinger(winner === seat ? "victory" : "defeat");
  }, [winner, seat]);

  const drop = useCallback((key: number) => setNumbers((shown) => shown.filter((each) => each.key !== key)), []);

  // The table's status line already says whose turn it is, so none of this is read out.
  return (
    <>
      <div ref={layer} aria-hidden="true" data-testid="match-effects" className="pointer-events-none absolute left-0 top-0 z-30 size-0" />
      <div aria-hidden="true" className="contents">
        {numbers.map(({ key, ...number }) => (
          <FloatingNumber key={key} {...number} speedMultiplier={speed} onComplete={() => drop(key)} />
        ))}
        <AnimatePresence>
          {banner && (
            <motion.div
              key={banner}
              initial={still ? false : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 * speed }}
              className="pointer-events-none fixed inset-x-0 top-[38dvh] z-40 flex justify-center px-4"
            >
              <span data-testid="turn-banner" className="max-w-full truncate rounded-full border border-(--m-line) bg-(--m-chip) px-8 py-3 font-display text-2xl text-(--m-chip-ink) shadow-2xl">
                {banner === seat ? t("turnTrack.yours") : t("turnTrack.theirs", { name: names[banner] })}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
