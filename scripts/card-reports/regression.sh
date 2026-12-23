#!/usr/bin/env bash
set -euo pipefail
[[ "$GITHUB_HEAD_REF" =~ ^card-fix/([1-9][0-9]*)- ]] || exit 1
name="card_report_${BASH_REMATCH[1]}_regression"
dir=crates/engine/tests/integration
git diff --unified=0 "$BASE" HEAD -- "$dir" > "$RUNNER_TEMP/test.diff"
grep -Eq "^\\+ *(pub +)?fn +$name\\(" "$RUNNER_TEMP/test.diff"
# Run only the binary containing the regression. Its shard is explicit in the PR.
target=$(sed -nE 's/^.*Card-Test: (integration(_[2-5])?)\r?$/\1/p' <<<"$PR_BODY")
[[ "$target" =~ ^integration(_[2-5])?$ ]] || exit 1
args=(test --locked -p phase-engine --test "$target" "$name" -- --test-threads=1)
git worktree add --detach "$RUNNER_TEMP/before" "$BASE"
git diff --binary "$BASE" HEAD -- "$dir" | git -C "$RUNNER_TEMP/before" apply
export CARGO_TARGET_DIR="$RUNNER_TEMP/build"
cd "$RUNNER_TEMP/before"
rc=0
cargo "${args[@]}" > "$RUNNER_TEMP/red" 2>&1 || rc=$?
tail -50 "$RUNNER_TEMP/red"
[[ $rc == 101 ]]
grep -Eq "^test ([[:alnum:]_]+::)*$name \.\.\. FAILED$" "$RUNNER_TEMP/red"
grep -Fq 'test result: FAILED. 0 passed; 1 failed;' "$RUNNER_TEMP/red"
cd "$GITHUB_WORKSPACE"
cargo "${args[@]}" 2>&1 | tee "$RUNNER_TEMP/green"
grep -Eq "^test ([[:alnum:]_]+::)*$name \.\.\. ok$" "$RUNNER_TEMP/green"
grep -Fq 'test result: ok. 1 passed; 0 failed;' "$RUNNER_TEMP/green"
