#!/usr/bin/env node
// Checks each game's official rules source (games/registry.json) and reports
// which changed since the last run. With --update it writes the new signatures
// back to the registry; the weekly workflow turns that into a PR.
//
//   node scripts/game-data/watch-rules.mjs [--update] [--report report.md]
//
// Exit code 1 when a source couldn't be read or no longer matches its pattern,
// so a broken watch is noticed instead of silently reporting "unchanged".
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const registryPath = fileURLToPath(new URL("../../games/registry.json", import.meta.url));

/** What identifies the current rules version on a fetched page. */
export function signatureOf(rules, body) {
  if (rules.watch === "hash") return createHash("sha256").update(body).digest("hex").slice(0, 16);
  const matches = body.match(new RegExp(rules.pattern, "g")) ?? [];
  return matches.length ? [...new Set(matches)].sort().join("\n") : null;
}

/** Compares one game's source against its stored signature. */
export function check(game, body) {
  if (game.rules.watch === "manual") return { status: "manual", note: `${game.rules.known}. ${game.rules.why}` };
  const signature = signatureOf(game.rules, body);
  if (!signature) return { status: "broken", note: "The page no longer contains a rules link matching the pattern." };
  if (game.rules.signature === null) return { status: "baseline", signature };
  return signature === game.rules.signature ? { status: "unchanged", signature } : { status: "changed", signature };
}

export function report(results) {
  const rows = results.map(({ game, status, signature, note }) => {
    const what = note ?? (game.rules.watch === "hash" ? `content ${signature}` : signature?.replaceAll("\n", ", "));
    return `| ${game.name} | ${status} | ${what ?? ""} | ${game.rules.page} |`;
  });
  return ["| Game | Rules | Current source | Watched page |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const registry = JSON.parse(readFileSync(registryPath, "utf8"));
  const results = [];
  for (const game of registry.games) {
    if (game.rules.watch === "manual") {
      results.push({ game, ...check(game, "") });
      continue;
    }
    try {
      const response = await fetch(game.rules.page, { headers: { "user-agent": "CommandTable rules watch (+https://commandtable.win)" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      results.push({ game, ...check(game, await response.text()) });
    } catch (error) {
      results.push({ game, status: "broken", note: `Could not fetch: ${error.message}` });
    }
  }
  const table = report(results);
  console.log(table);
  const reportAt = args.indexOf("--report");
  if (reportAt >= 0) writeFileSync(args[reportAt + 1], `${table}\n`);
  if (args.includes("--update")) {
    for (const { game, status, signature } of results) {
      if (status === "changed" || status === "baseline") game.rules.signature = signature;
    }
    writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`);
  }
  if (results.some((r) => r.status === "broken")) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
