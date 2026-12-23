#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
"${TSC:-client/node_modules/.bin/tsc}" --strict --noUncheckedIndexedAccess --target es2022 --module commonjs --outDir "$out" --rootDir client/src/games client/src/games/lorcana/engine/localPort.ts client/src/games/digimon/engine/localPort.ts client/src/games/shared/match/practice.ts
node games/match-lab/test.cjs "$out"
