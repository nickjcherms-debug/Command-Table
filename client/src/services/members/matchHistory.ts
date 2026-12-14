import type { GameState, PlayerId, WaitingFor } from "../../adapter/types";
import { getPlayerId } from "../../hooks/usePlayerId";
import { useGameStore, type GameMode } from "../../stores/gameStore";
import { useMemberStore } from "../../stores/memberStore";
import { getPlayerDisplayName } from "../../stores/multiplayerStore";
import { getSupabaseClient, isSupabaseConfigured } from "../cloudSync/supabaseClient";

/**
 * Writes each finished Magic game to the member's own history (kept 90 days,
 * supabase/platform.sql record_match). One record per game id: the database
 * ignores a repeat, so a resumed or re-rendered result never double counts.
 */

export interface MatchRecord {
  room: string;
  format: string;
  opponents: string[];
  outcome: "won" | "lost" | "draw";
  startedAt: string | null;
}

/** Pure: the record for a finished game, or null when there is nothing to keep. */
export function matchRecordFor(input: {
  gameId: string | null;
  mode: GameMode | null;
  waitingFor: WaitingFor | null;
  state: GameState | null;
  me: PlayerId;
  nameOf: (player: PlayerId) => string;
}): MatchRecord | null {
  const { gameId, mode, waitingFor, state, me, nameOf } = input;
  if (!gameId || !state || waitingFor?.type !== "GameOver" || mode === "spectate") return null;
  const winner = waitingFor.data.winner;
  const format = state.format_config?.format;
  return {
    room: gameId,
    format: typeof format === "string" ? format : "Custom",
    opponents: state.players
      .map((p) => p.id)
      .filter((id) => id !== me)
      .map((id) => (mode === "ai" || mode === "native-ai" ? "AI" : nameOf(id))),
    outcome: winner === null ? "draw" : winner === me ? "won" : "lost",
    startedAt: null,
  };
}

let installed = false;

export function installMatchHistoryRecorder(): void {
  if (installed || !isSupabaseConfigured()) return;
  installed = true;
  const recorded = new Set<string>();
  useGameStore.subscribe((s) => {
    const record = matchRecordFor({
      gameId: s.gameId,
      mode: s.gameMode,
      waitingFor: s.waitingFor,
      state: s.gameState,
      me: getPlayerId(),
      nameOf: (player) => getPlayerDisplayName(player, undefined, "seat"),
    });
    if (!record || recorded.has(record.room) || useMemberStore.getState().status !== "member") return;
    recorded.add(record.room);
    void getSupabaseClient().rpc("record_match", {
      p_room: record.room,
      p_game: "mtg",
      p_format: record.format,
      p_opponents: record.opponents,
      p_outcome: record.outcome,
      p_started_at: record.startedAt,
    });
  });
}

const recordedDigimon = new Set<string>();

/** Writes a finished Digimon match to the member's history (same table, game "digimon"), once per match id. */
export function recordDigimonMatch(record: MatchRecord): void {
  if (!isSupabaseConfigured() || useMemberStore.getState().status !== "member" || recordedDigimon.has(record.room)) return;
  recordedDigimon.add(record.room);
  void getSupabaseClient().rpc("record_match", {
    p_room: record.room,
    p_game: "digimon",
    p_format: record.format,
    p_opponents: record.opponents,
    p_outcome: record.outcome,
    p_started_at: record.startedAt,
  });
}
