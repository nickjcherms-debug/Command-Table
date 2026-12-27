#!/usr/bin/env node
// Workflow doctor (.github/workflows/workflow-doctor.yml). Repairs what can be
// repaired without code, and files an issue for what can't:
//
//   * a run that failed because its runner died ("lost communication", shutdown
//     signal) is re-run, up to its 3rd attempt;
//   * a deploy of main that was cancelled (superseded) is re-dispatched when no
//     other deploy is queued and main's head was never deployed;
//   * a deploy that refused to publish because main had moved on is left alone:
//     it stays a failed run, since later deploys compare with the last success;
//   * every other failure of a main/scheduled run becomes one issue per
//     workflow and step (label `workflow-failure`), with the error lines and a
//     hint for failures seen before; the midnight fixer drafts a PR for it
//     (scripts/card-reports/FIXER.md). A later successful run closes it;
//   * on its schedule it checks that commandtable.win serves the build of the
//     last successful deploy, and redeploys once if something replaced it.
//
// PR-branch failures are only re-run (infra) — fixing a PR is its author's job.

const API = "https://api.github.com";
const DEPLOY = "commandtable-deploy.yml";
const LABEL = "workflow-failure";
const SITE_BUILD = "https://commandtable.win/build.json";

export const INFRA = [
  /lost communication with the server/i,
  /runner has received a shutdown signal/i,
  /received request to deprovision/i,
  /Failed to connect to the runner/i,
];

/** deploy-cf.sh stopped an outdated build; the newer main commit has its own deploy. */
export const isStaleDeploy = (text) => /^(\S+Z )?Refusing stale deployment\. Current main is [0-9a-f]{40}\.\r?$/m.test(text);

// Failures seen before, with what fixed them.
export const KNOWN = [
  {
    match: /Assets exceeding the limit|maximumFileSizeToCacheInBytes/,
    hint: "A built file is over the PWA precache limit. Add it to `globIgnores` in client/vite.config.ts if it is loaded on demand (see #54), or raise `maximumFileSizeToCacheInBytes`.",
  },
  {
    match: /files over the 25 MiB Workers asset limit/,
    hint: "A file in client/dist is over Cloudflare's 25 MiB asset limit. Serve it from R2 (data-files.json) or split it.",
  },
  {
    match: /No space left on device/,
    hint: "The runner's disk filled up. Free space before the heavy step (remove unused toolchains) or drop build caches.",
  },
  {
    match: /Authentication error|code: 10000|Unauthorized/i,
    hint: "Cloudflare rejected the API token. Check that CLOUDFLARE_API_TOKEN is set and has the permissions this step needs.",
  },
  {
    match: /FAIL |AssertionError|test result: FAILED|panicked at/,
    hint: "A test failed. Reproduce it locally from the log lines below.",
  },
];

export function supersededBy(run, successes) {
  return successes.some((r) => r.id !== run.id && Date.parse(r.created_at) > Date.parse(run.created_at));
}

export function classify(text) {
  if (INFRA.some((re) => re.test(text))) return { kind: "infra" };
  const known = KNOWN.find((k) => k.match.test(text));
  return { kind: "code", hint: known?.hint ?? null };
}

// Whole words only: env dumps carry names like CACHE_ON_FAILURE.
const SETTING_LINE = /^\s*[\w-]+: /; // `key: value` lines of a step's env/with block
const ERROR_LINE = /\berror\b|\bfail(ed|ure)?\b|FAIL\s|exceed|panicked|exit code [1-9]/i;

/** The lines worth reading: errors and their neighbours, without debug noise. */
export function errorExcerpt(log, max = 40) {
  const all = log
    .split("\n")
    .filter((l) => !l.includes("##[debug]"))
    .map((l) => l.replace(/^\S+Z /, "").replace(/\x1b\[[0-9;]*m/g, ""));
  // The failing step is the last one in the log; earlier steps only add setup noise.
  const lastStep = all.findLastIndex((l) => l.startsWith("##[group]Run "));
  const lines = all.slice(Math.max(0, lastStep));
  const hits = new Set();
  lines.forEach((l, i) => {
    if (ERROR_LINE.test(l) && !SETTING_LINE.test(l)) for (let j = Math.max(0, i - 2); j <= i + 4; j++) hits.add(j);
  });
  const picked = [...hits].sort((a, b) => a - b).map((i) => lines[i]);
  return (picked.length ? picked : lines.slice(-max)).slice(-max).join("\n");
}

const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPOSITORY;

async function gh(method, path, body) {
  const res = await fetch(`${API}/repos/${repo}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && !(path === "/labels" && res.status === 422)) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  if (res.status === 204 || res.headers.get("content-type")?.includes("json") === false) return res.text();
  return res.json();
}

async function failedJobsText(run) {
  const { jobs } = await gh("GET", `/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
  const out = [];
  for (const job of jobs.filter((j) => j.conclusion === "failure")) {
    const notes = await gh("GET", `/check-runs/${job.id}/annotations`).catch(() => []);
    const log = await gh("GET", `/actions/jobs/${job.id}/logs`).catch(() => "");
    const step = job.steps?.find((s) => s.conclusion === "failure")?.name ?? "(no step)";
    out.push({ job: job.name, step, url: job.html_url, text: `${notes.map((n) => n.message).join("\n")}\n${typeof log === "string" ? log : ""}` });
  }
  return out;
}

async function openIssues() {
  return gh("GET", `/issues?labels=${LABEL}&state=open&per_page=100`);
}

async function report(run, failure) {
  const { hint } = classify(failure.text);
  const title = `Workflow failure: ${run.name} / ${failure.job} / ${failure.step}`;
  const body = [
    `[${run.name} run ${run.id}](${run.html_url}) failed on \`${run.head_branch}\` (${run.head_sha.slice(0, 10)}), job [${failure.job}](${failure.url}), step **${failure.step}**.`,
    hint ? `\n**Seen before:** ${hint}` : "",
    "\n```text\n" + errorExcerpt(failure.text).replaceAll("```", "ʼʼʼ") + "\n```",
    "\nThe midnight fixer drafts a fix PR for this issue (scripts/card-reports/FIXER.md); a successful run closes it.",
  ].join("\n");
  await gh("POST", "/labels", { name: LABEL, color: "b60205" });
  const existing = (await openIssues()).find((i) => i.title === title);
  if (existing) await gh("POST", `/issues/${existing.number}/comments`, { body: `Failed again.\n\n${body}` });
  else await gh("POST", "/issues", { title, body, labels: [LABEL] });
}

async function closeFixed(run) {
  for (const issue of await openIssues()) {
    if (!issue.title.startsWith(`Workflow failure: ${run.name} /`)) continue;
    await gh("POST", `/issues/${issue.number}/comments`, { body: `Fixed: [run ${run.id}](${run.html_url}) succeeded on ${run.head_sha.slice(0, 10)}.` });
    await gh("PATCH", `/issues/${issue.number}`, { state: "closed", state_reason: "completed" });
  }
}

async function deployRuns(query) {
  return (await gh("GET", `/actions/workflows/${DEPLOY}/runs?per_page=20&${query}`)).workflow_runs;
}

async function deployBusy() {
  const [queued, running] = await Promise.all([deployRuns("status=queued"), deployRuns("status=in_progress")]);
  return queued.length + running.length > 0;
}

async function dispatchDeploy(reason) {
  console.log(`dispatching deploy: ${reason}`);
  await gh("POST", `/actions/workflows/${DEPLOY}/dispatches`, { ref: "main" });
}

async function onWorkflowRun(run) {
  const onMain = run.head_branch === "main" || run.event === "schedule";
  if (run.conclusion === "success") {
    if (onMain) await closeFixed(run);
    return;
  }
  if (run.conclusion === "cancelled") {
    if (!run.path.endsWith(DEPLOY) || run.head_branch !== "main") return;
    const head = (await gh("GET", "/commits/main")).sha;
    const deployed = (await deployRuns("status=success&branch=main")).some((r) => r.head_sha === head);
    if (!deployed && !(await deployBusy())) await dispatchDeploy(`cancelled run ${run.id} left ${head.slice(0, 10)} undeployed`);
    return;
  }
  if (run.conclusion !== "failure") return;
  const failures = await failedJobsText(run);
  const infra = failures.length > 0 && failures.every((f) => classify(f.text).kind === "infra");
  if (infra && run.run_attempt < 3) {
    console.log(`re-running failed jobs of ${run.id} (attempt ${run.run_attempt}): runner failure`);
    await gh("POST", `/actions/runs/${run.id}/rerun-failed-jobs`);
    return;
  }
  if (!onMain) return;
  // A re-run of an old commit that failed after a newer run already succeeded is history, not news.
  const { workflow_runs: later } = await gh("GET", `/actions/workflows/${run.workflow_id}/runs?status=success&branch=${run.head_branch}&per_page=5`);
  if (supersededBy(run, later)) return console.log(`run ${run.id} is superseded by a later success`);
  for (const failure of failures) {
    if (isStaleDeploy(failure.text)) console.log(`${failure.job} of ${run.id} stopped because main moved on`);
    else await report(run, failure);
  }
}

// Keeps the Actions list readable: the doctor's own finished runs older than a day,
// and cancelled or skipped runs of any workflow older than a week.
export function prunable(runs, now, selfId) {
  const age = (run) => now - Date.parse(run.created_at);
  return runs
    .filter((run) => run.status === "completed" && run.id !== selfId)
    .filter((run) => (run.name === "Workflow doctor" && age(run) > 864e5) || (["cancelled", "skipped"].includes(run.conclusion) && age(run) > 7 * 864e5))
    .map((run) => run.id);
}

async function prune() {
  const runs = [];
  // shortcut: looks at the newest 1000 runs, enough at four doctor runs a day.
  for (let page = 1; page <= 10; page += 1) {
    const { workflow_runs: batch } = await gh("GET", `/actions/runs?status=completed&per_page=100&page=${page}`);
    runs.push(...batch);
    if (batch.length < 100) break;
  }
  const ids = prunable(runs, Date.now(), Number(process.env.GITHUB_RUN_ID));
  for (const id of ids) await gh("DELETE", `/actions/runs/${id}`);
  console.log(`pruned ${ids.length} runs`);
}

async function checkLiveSite() {
  const res = await fetch(SITE_BUILD, { cache: "no-store" });
  // Old single-page clients may serve index.html with HTTP 200 for build.json.
  // Treat a missing marker as drift, but do not publish on transient HTTP errors.
  if (!res.ok && res.status !== 404) throw new Error("Build probe failed: " + res.status);
  const manifest = res.ok ? await res.json().catch(() => null) : null;
  const live = typeof manifest?.build === "string" && /^[0-9a-f]{7,40}$/.test(manifest.build)
    ? manifest.build : "missing-or-invalid";
  const [last] = await deployRuns("status=success&branch=main");
  if (!last) return console.log(`live build ${live}, last deploy ${last?.head_sha}: nothing to compare`);
  if (last.head_sha.startsWith(live)) {
    console.log(`live build ${live} matches`);
    return closeFixed({ ...last, name: "Live site check" }); // no workflow run is named this, so nothing else closes these issues
  }
  if (await deployBusy()) return console.log("live build differs, but a deploy is already running");
  // Don't loop: if our own redeploy already ran and the site still differs, ask a human.
  const recent = (await deployRuns("event=workflow_dispatch&branch=main"))[0];
  if (recent && recent.actor?.login === "github-actions[bot]" && Date.now() - Date.parse(recent.created_at) < 12 * 3600e3) {
    return report({ ...last, name: "Live site check" }, {
      job: "commandtable.win",
      step: "serves an older build",
      url: last.html_url,
      text: `commandtable.win serves build ${live}, but the last successful deploy was ${last.head_sha.slice(0, 10)}, even after a redeploy. Something outside the deploy workflow is uploading to the command-table Worker.`,
    });
  }
  await dispatchDeploy(`commandtable.win serves ${live}, last deploy was ${last.head_sha.slice(0, 10)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!token || !repo) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are required");
  const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(await import("node:fs").then((fs) => fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"))) : {};
  if (event.workflow_run) await onWorkflowRun(event.workflow_run);
  else {
    await checkLiveSite();
    await prune();
  }
}
