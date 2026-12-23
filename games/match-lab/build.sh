#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
"${ESBUILD:-client/node_modules/.bin/esbuild}" client/src/games/shared/match/practice.ts --bundle --format=iife --global-name=Lab --outfile="$tmp"
sed -e "/BUNDLE/r $tmp" -e '/BUNDLE/d' games/match-lab/duel.html > Relay-Duel.html
