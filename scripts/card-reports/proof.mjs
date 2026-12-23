// Only accept an explicit repair linked to this issue in this repository.
export async function verifiedRepair(issue, get, repo) {
  const n = issue.number;
  const labels = (issue.labels ?? []).map(l => l.name ?? l);
  const game = labels.find(l => /^game:(lorcana|onepiece|digimon|fab|swu|gundam)$/.test(l))?.slice(5);
  if (labels.includes("game-card-report") && !game) return null;
  const prefix = game ? "game-fix/" + n + "-" + game + "-" : "card-fix/" + n + "-";
  const pulls = await get("/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=100");
  for (const pr of pulls) {
    if (!pr.merged_at || Date.parse(pr.merged_at) < Date.parse(issue.created_at) ||
        pr.head.repo?.full_name !== repo || !pr.head.ref.startsWith(prefix) ||
        !pr.body?.split(/\r?\n/).some(line => line.trim() === "Fixes #" + n)) continue;
    const checks = await get("/commits/" + pr.head.sha + "/check-runs?per_page=100");
    const runs = checks.check_runs.filter(c => c.app?.slug === "github-actions");
    if (checks.total_count > 100 || runs.some(c => !["success","skipped"].includes(c.conclusion))) continue;
    const passed = name => runs.some(c => c.name === name && c.conclusion === "success");
    if (game) {
      if (passed("Game regression proof") && passed("Build and smoke match")) return pr.number;
      continue;
    }
    if (passed("Card regression proof") && passed("Card fix scope") &&
        [1,2,3,4,5,6].every(i => passed("Rust (tests " + i + "/6)"))) return pr.number;
  }
  return null;
}
