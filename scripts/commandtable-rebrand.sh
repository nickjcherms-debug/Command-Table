#!/usr/bin/env bash
# Apply CommandTable's rebrand to files brought in from upstream phase-rs.
#
# Usage: commandtable-rebrand.sh <file>...
# Same mapping as the original v0.139.0 import and the Dec 2026 sync: upstream
# domains, repo links, R2 bucket and product name become CommandTable's, and
# upstream maintainers named in code comments become "review"/"design note".
# Binary files are skipped. Idempotent: running it twice changes nothing more.
set -euo pipefail

for f in "$@"; do
  [ -f "$f" ] || continue
  grep -Iq . "$f" 2>/dev/null || continue # skip binary and empty files
  sed -i -E \
    -e 's#github\.com/phase-rs/phase#github.com/nickjcherms-debug/Command-Table#g' \
    -e 's#phase-rs/phase\##nickjcherms-debug/Command-Table\##g' \
    -e 's#phase-rs\\\.dev#commandtable\\.win#g' \
    -e 's#phase-rs\.dev#commandtable.win#g' \
    -e 's#https://phase\.rs#https://commandtable.win#g' \
    -e 's#phase\\\.rs#commandtable\\.win#g' \
    -e 's#phase-rs-data#commandtable-data#g' \
    -e 's#\[phase\.rs\]#[CommandTable]#g' \
    -e 's#phase\.rs#CommandTable#g' \
    -e 's#"productName": "Phase"#"productName": "CommandTable"#g' \
    -e "s/matthewevans/reviewer/g" \
    -e "s/Review of Matt's/Review of the reviewer's/g" \
    -e "s/\. Matt's /. The reviewer's /g" \
    -e 's#(// |\* )Matt (F[0-9]|R[0-9])#\1Review \2#g' \
    -e "s#(// |^)Matt's #\1The reviewer's #g" \
    -e "s/Matt's /the reviewer's /g" \
    -e 's/\bMatt, /Reviewer, /g' \
    -e 's/\(Matt /(review /g' \
    -e 's/\bMatt (F[0-9]|R[0-9]|review)/review \1/g' \
    -e 's#(// |\* )Howard(,? 20[0-9]{2}-)#\1Design note\2#g' \
    -e 's/\bHoward(,? 20[0-9]{2}-)/design note\1/g' \
    "$f"
done
