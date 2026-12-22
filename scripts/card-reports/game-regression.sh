#!/usr/bin/env bash
set -euo pipefail
[[ "$GITHUB_HEAD_REF" =~ ^game-fix/([1-9][0-9]*)-(lorcana|onepiece|digimon|fab|swu|gundam)- ]] || exit 1
id=${BASH_REMATCH[1]}
game=${BASH_REMATCH[2]}
testfile="games/$game/card-report-$id.test.mjs"
git diff --no-renames --name-only -z "$BASE" HEAD > "$RUNNER_TEMP/paths"
changed=false
while IFS= read -r -d '' path; do
  [[ "$path" == games/"$game"/* && ! -L "$path" ]] || exit 1
  if [[ "$path" != "$testfile" ]]; then changed=true; fi
done < "$RUNNER_TEMP/paths"
[[ $changed == true && -f "$testfile" ]]
git worktree add --detach "$RUNNER_TEMP/before" "$BASE"
cp "$testfile" "$RUNNER_TEMP/before/$testfile"
cd "$RUNNER_TEMP/before"
rc=0
node --test --test-reporter=tap "$testfile" > "$RUNNER_TEMP/red" 2>&1 || rc=$?
cat "$RUNNER_TEMP/red"
[[ $rc == 1 ]]
grep -Eq "^not ok 1 - card_report_${id}_regression$" "$RUNNER_TEMP/red"
grep -q 'ERR_ASSERTION' "$RUNNER_TEMP/red"
grep -qx '# tests 1' "$RUNNER_TEMP/red"
cd "$GITHUB_WORKSPACE"
node --test --test-reporter=tap "$testfile" | tee "$RUNNER_TEMP/green"
grep -Eq "^ok 1 - card_report_${id}_regression$" "$RUNNER_TEMP/green"
grep -qx '# pass 1' "$RUNNER_TEMP/green"
