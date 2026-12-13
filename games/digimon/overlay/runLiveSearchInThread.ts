// Browser build: replaces #api/bot/search/runLiveSearchInWorker.
// Upstream runs the bot's search in a Node worker thread. In Command Table the
// whole engine already runs inside a Web Worker, so the search runs here.
import type { BotSearchResult, BotSearchTask } from "#api/bot/search/BotSearchTask";
import { runBotSearchTask } from "#api/bot/search/runBotSearchTask";

export function runLiveSearchInWorker({
  task,
  signal,
}: {
  task: BotSearchTask;
  signal: AbortSignal;
}): Promise<BotSearchResult> {
  // Upstream serializes the task to post it to the worker; keep that copy so
  // the search can never mutate the live match.
  return runBotSearchTask({ task: JSON.parse(JSON.stringify(task)) as BotSearchTask, signal });
}
