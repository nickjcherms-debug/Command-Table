#!/usr/bin/env bash
# Bring upstream phase-rs changes into CommandTable as a 3-way patch.
#
# Usage: upstream-sync.sh [upstream-ref]   (default: upstream/main; the caller
#        adds and fetches the `upstream` remote, https://github.com/phase-rs/phase)
#
# The fork shares no git history with upstream, so a merge is impossible: this
# translates both Phase snapshots into Command Table paths, applies their diff
# with `git apply -3`, rebrands changed files, then records the upstream commit.
#
# Left out on purpose (CommandTable removed or replaced them):
#   - upstream's .github/workflows, CODEOWNERS, FUNDING.yml, dependabot.yml
#   - upstream music (CommandTable ships CC0/CC-BY tracks, see CREDITS.md)
#   - upstream's self-hosted server setup (Docker, deploy/), which CommandTable removed
#   - any file upstream changes that the fork has deleted, and any file upstream
#     adds that the fork already has (listed for review)
#
# Exit: 0 clean (or nothing new), 2 applied with conflict markers to resolve,
# 1 failure. Writes a summary to $SYNC_SUMMARY (default: /tmp/upstream-sync.md).
set -euo pipefail
cd "$(dirname "$0")/.."

ref="${1:-upstream/main}"
summary="${SYNC_SUMMARY:-/tmp/upstream-sync.md}"
base="$(tr -d '[:space:]' < .upstream-sync)"
head="$(git rev-parse "$ref")"

if [ "$base" = "$head" ]; then
  echo "Already in sync with upstream ${head:0:10}."
  : > "$summary"
  exit 0
fi

# Build both sides with the same path and import mapping. Three-way application
# can then compare the normalized base blob with the local moved file.
layout_trees="$(python3 scripts/phase-source-layout.py "$base" "$head")"
mapfile -t trees <<< "$layout_trees"
before_tree="${trees[0]}"
after_tree="${trees[1]}"

fixed_excludes=(
  '.github/workflows/*'
  '.github/CODEOWNERS'
  '.github/FUNDING.yml'
  '.github/dependabot.yml'
  'client/public/audio/music/*'
  # Self-hosted server setup, removed (CommandTable runs on Cloudflare).
  'deploy/*'
  'docker/*'
  'Dockerfile'
  '.dockerignore'
  'scripts/build-selfhost-web.sh'
  'client/src/config/__tests__/chartUrlGrammar.test.ts'
  'client/deploy/phase-web/*'
)
excluded_paths=()
deleted_upstream=() # removed after the apply: a delete fails if the fork edited the file
touched=()
is_fixed_exclude() {
  local pattern
  for pattern in "${fixed_excludes[@]}"; do
    [[ "$1" == $pattern ]] && return 0
  done
  return 1
}

while IFS= read -r -d '' status && IFS= read -r -d '' path; do
  is_fixed_exclude "$path" && continue
  case "$status" in
    M|T)
      if [[ -e "$path" || -L "$path" ]]; then touched+=("$path"); else excluded_paths+=("$path"); fi ;;
    D)
      if [[ -e "$path" || -L "$path" ]]; then deleted_upstream+=("$path"); else excluded_paths+=("$path"); fi ;;
    A)
      if [[ -e "$path" || -L "$path" ]]; then excluded_paths+=("$path"); else touched+=("$path"); fi ;;
  esac
done < <(git diff --no-renames --name-status -z "$before_tree" "$after_tree")

args=()
for p in "${fixed_excludes[@]}" "${excluded_paths[@]}" "${deleted_upstream[@]}"; do args+=(--exclude="$p"); done

scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
git diff --binary --no-renames "$before_tree" "$after_tree" > "$scratch/upstream.patch"
if [ -s "$scratch/upstream.patch" ]; then
  if git apply -3 "${args[@]}" "$scratch/upstream.patch" > "$scratch/apply.log" 2>&1; then
    :
  elif [ -z "$(git ls-files -u)" ]; then
    cat "$scratch/apply.log" >&2
    exit 1
  fi
fi
for p in "${deleted_upstream[@]}"; do git rm -q -- "$p"; done

# Rebrand everything the patch touched (added or modified, text only).
bash scripts/commandtable-rebrand.sh "${touched[@]}"
echo "$head" > .upstream-sync
# CommandTable tracks the generated protocol-version mirror; refresh it.
node scripts/protocol-versions.mjs generate >/dev/null

mapfile -t conflicts < <(
  git diff --name-only --diff-filter=U
  if [ "${#touched[@]}" -gt 0 ]; then
    git grep -lE '^(<<<<<<< ours|>>>>>>> theirs)$' -- "${touched[@]}" 2>/dev/null || true
  fi
)
mapfile -t conflicts < <(printf '%s\n' "${conflicts[@]}" | sed '/^$/d' | sort -u)

{
  echo "Upstream phase-rs \`${base:0:10}\` → \`${head:0:10}\`: $(git rev-list --count "$base..$head" 2>/dev/null || echo '?') commits."
  echo
  if [ "${#conflicts[@]}" -gt 0 ]; then
    echo "**${#conflicts[@]} file(s) have conflict markers to resolve:**"
    printf -- '- `%s`\n' "${conflicts[@]}"
  else
    echo "Applied cleanly."
  fi
  if [ "${#deleted_upstream[@]}" -gt 0 ]; then
    echo
    echo "Deleted (removed upstream):"
    printf -- '- `%s`\n' "${deleted_upstream[@]}"
  fi
  if [ "${#excluded_paths[@]}" -gt 0 ]; then
    echo
    echo "Skipped (deleted in the fork, or added upstream where the fork already has a file):"
    printf -- '- `%s`\n' "${excluded_paths[@]}"
  fi
} > "$summary"
cat "$summary"
[ "${#conflicts[@]}" -eq 0 ] || exit 2
