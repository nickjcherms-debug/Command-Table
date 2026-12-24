// Results of the nightly card play check: files one issue per failing card and
// writes the run summary.
//
//   node scripts/card-play/report.mjs --results a.jsonl,b.jsonl --queue queue.json --out dir [--file-issues] [--infra]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { issueFor } from "../card-reports/nightly.mjs";

const RANK = { fail: 3, infra: 2, look: 1, pass: 0 };
const ISSUE_LIMIT = 25;
const LEVELS = { 1: "plays without errors", 2: "does what its text says", 3: "shows in the browser" };

/** One result per game + card; the worst status wins, keeping its level and error. */
export function mergeResults(...lists) {
  const byKey = new Map();
  for (const r of lists.flat()) {
    const key = `${r.game}\u0000${r.card}`;
    const seen = byKey.get(key);
    if (!seen || RANK[r.status] > RANK[seen.status]) byKey.set(key, { ...seen, ...r });
  }
  return [...byKey.values()];
}

/** A run where at least half the results are `infra` broke for its own reasons: file nothing. */
export const isInfraRun = (results) => results.length > 0 && results.filter((r) => r.status === "infra").length * 2 >= results.length;

function replay(r) {
  const one = JSON.stringify([{ game: r.game, card: r.card, since: "replay" }]);
  return r.game === "mtg"
    ? `echo '${one}' > one.json && cargo run --profile server-release -p phase-ai --bin card-play -- --cards one.json --db client/public/card-data.json --out out.jsonl`
    : `echo '${one}' > one.json && node games/${r.game}/build.mjs && node games/card-play.mjs --cards one.json --out out.jsonl`;
}

function issueBody(r) {
  return [
    `The nightly card play check played **${r.card}** and it failed level ${r.level}: ${LEVELS[r.level] ?? "unknown"}.`,
    "",
    "```",
    r.error ?? "(no error text)",
    "```",
    "",
    `Seed: \`${r.seed ?? "none"}\`. Replay:`,
    "",
    "```sh",
    replay(r),
    "```",
  ].join("\n");
}

export function planIssues(results, openIssuesByTitle, limit = ISSUE_LIMIT) {
  const create = [];
  const comment = [];
  const over = [];
  for (const r of results.filter((x) => x.status === "fail")) {
    const { title, labels } = issueFor(r.game, r.card);
    const number = openIssuesByTitle.get(title);
    const body = issueBody(r);
    if (number) comment.push({ number, body });
    else if (create.length < limit) create.push({ title, labels: [...new Set([...labels, "card-report", "play-check"])], body });
    else over.push(r);
  }
  const summary = over.length
    ? {
        title: `Card play check: ${over.length} more failing cards`,
        labels: ["play-check"],
        body: ["Past the 25-issue limit for one night:", "", ...over.map((r) => `- ${r.game}: **${r.card}**, level ${r.level}: ${r.error ?? ""}`)].join("\n"),
      }
    : null;
  return { create, comment, summary };
}

/** Tomorrow's queue: the leftovers, plus tonight's cards that did not get a real answer, keeping their dates. */
export function nextQueue({ queue, tonight, results, infra }) {
  const unanswered = new Set(results.filter((r) => r.status === "infra").map((r) => `${r.game}\u0000${r.card}`));
  const again = tonight.filter((e) => infra || unanswered.has(`${e.game}\u0000${e.card}`));
  return [...queue, ...again];
}

export function summaryMarkdown(results, queuedCount) {
  const games = [...new Set(results.map((r) => r.game))].sort();
  const count = (game, status) => results.filter((r) => r.game === game && (!status || r.status === status)).length;
  const rows = games.map((g) => `| ${g} | ${count(g)} | ${count(g, "pass")} | ${count(g, "fail")} | ${count(g, "look")} |`);
  const looks = results.filter((r) => r.status === "look").map((r) => `- ${r.game}: **${r.card}**: ${r.error ?? ""}`);
  return [
    "## Nightly card play check",
    "",
    "| Game | Played | Passed | Failed | Needs a look |",
    "|---|---|---|---|---|",
    ...rows,
    "",
    `${queuedCount} cards queued for tomorrow.`,
    ...(looks.length ? ["", "### Needs a human look", "", ...looks] : []),
  ].join("\n");
}

const readLines = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

async function gh(method, path, body) {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    method,
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && !(method === "POST" && path === "/labels" && res.status === 422)) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

async function openIssues() {
  const titles = new Map();
  for (const label of ["card-report", "game-card-report"]) {
    for (let page = 1; ; page++) {
      const issues = await gh("GET", `/issues?labels=${label}&state=open&per_page=100&page=${page}`);
      for (const i of issues) titles.set(i.title, i.number);
      if (issues.length < 100) break;
    }
  }
  return titles;
}

async function main() {
  const { values: a } = parseArgs({
    options: {
      results: { type: "string" }, queue: { type: "string" }, tonight: { type: "string" }, out: { type: "string" },
      "file-issues": { type: "boolean" }, infra: { type: "boolean" },
    },
  });
  const results = mergeResults(...a.results.split(",").map(readLines));
  const readJson = (file) => (file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : []);
  const queue = readJson(a.queue);
  const infra = a.infra || isInfraRun(results);
  const next = nextQueue({ queue, tonight: readJson(a.tonight), results, infra });
  mkdirSync(a.out, { recursive: true });
  writeFileSync(join(a.out, "queue-next.json"), JSON.stringify(next, null, 2));
  writeFileSync(join(a.out, "report.json"), JSON.stringify(results, null, 2));
  const summary = summaryMarkdown(results, next.length) + (infra ? "\n\nThis run broke for its own reasons; no issues were filed." : "");
  writeFileSync(join(a.out, "summary.md"), summary);
  if (!a["file-issues"] || infra) return console.log(summary);
  await gh("POST", "/labels", { name: "play-check", color: "5319e7", description: "Found by the nightly card play check" });
  const plan = planIssues(results, await openIssues());
  for (const issue of plan.create) await gh("POST", "/issues", issue);
  for (const { number, body } of plan.comment) await gh("POST", `/issues/${number}/comments`, { body });
  if (plan.summary) await gh("POST", "/issues", plan.summary);
  console.log(summary);
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) await main();
