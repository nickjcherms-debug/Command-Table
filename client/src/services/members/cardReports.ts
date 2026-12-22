import { getSupabaseClient, isSupabaseConfigured } from "../cloudSync/supabaseClient";

/** Card reports (supabase/card_reports.sql). Filed by members; checked and
 *  fixed by the nightly job (scripts/card-reports/). */

export type CardReportSource = "game" | "viewer" | "deck_builder";
/** The games card_reports.sql accepts. */
export type CardReportGame = "mtg" | "lorcana" | "onepiece" | "digimon" | "fab" | "swu" | "gundam";

export type CardReportProgress =
  | "received"
  | "checking"
  | "confirmed"
  | "not_a_bug"
  | "fixing"
  | "fixed"
  | "needs_owner";

export interface CardReportSubmission {
  oracleId: string;
  faceName: string;
  name: string;
  source: CardReportSource;
  zone: string | null;
  turn: number | null;
  gameMode: string | null;
  supported: number | null;
  total: number | null;
  note: string;
  log: string;
  /** Defaults to "mtg". */
  game?: CardReportGame;
  /** The card's own text, for games whose card data lives in their engine
   *  (Magic's comes from Scryfall instead). */
  cardText?: string;
}

export interface MyCardReport {
  id: number;
  card_name: string;
  status: CardReportProgress;
  verdict: string;
  issue_number: number | null;
  created_at: string;
}

export const REPORT_NOTE_MAX = 500;
const REPORT_LOG_MAX = 8000;
const REPORT_CARD_TEXT_MAX = 4000;

/** Files one report. Resolves false when it could not be sent (signed out,
 *  daily limit reached, offline); the caller lets the player try again. */
export async function submitCardReport(report: CardReportSubmission): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const { error } = await getSupabaseClient().rpc("report_card", {
    p_game: report.game ?? "mtg",
    p_card_name: report.name.slice(0, 200),
    p_oracle_id: report.oracleId,
    p_face_name: report.faceName,
    p_source: report.source,
    p_zone: report.zone ?? "",
    p_turn: report.turn,
    p_game_mode: report.gameMode ?? "",
    p_supported: report.supported,
    p_total: report.total,
    p_note: report.note.trim().slice(0, REPORT_NOTE_MAX),
    // Keep the newest lines: they are the ones next to the problem.
    p_log: report.log.slice(-REPORT_LOG_MAX),
    // Only sent when there is text, so Magic reports call report_card exactly as before.
    ...(report.cardText ? { p_card_text: report.cardText.slice(0, REPORT_CARD_TEXT_MAX) } : {}),
  });
  return !error;
}

export async function loadMyCardReports(me: string): Promise<MyCardReport[]> {
  const { data, error } = await getSupabaseClient()
    .from("card_reports")
    .select("id, card_name, status, verdict, issue_number, created_at")
    .eq("reporter", me)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw error;
  return data as MyCardReport[];
}
