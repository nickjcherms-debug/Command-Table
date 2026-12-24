#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# r2.dev does not compress on the fly; we pre-compress every uploaded JSON with
# brotli and store Content-Encoding: br (consumers fetch via browser/Bun fetch,
# which decodes transparently). Fail early if brotli is missing.
command -v brotli >/dev/null || { echo "ERROR: brotli required (brew install brotli)"; exit 1; }

# Only a current main build may update the production Worker. A queued
# re-run can become stale while compiling, so recheck before publication.
require_current_main() {
  local tip
  if [[ "${GITHUB_ACTIONS:-}" != true || "${GITHUB_REF:-}" != refs/heads/main ]]; then
    echo "Production releases must run through GitHub Actions on main." >&2
    exit 1
  fi
  tip=$(git ls-remote --exit-code origin refs/heads/main | cut -f1)
  if [[ -z "$tip" || "$tip" != "${GITHUB_SHA:-}" || "$tip" != "$(git rev-parse HEAD)" ]]; then
    echo "Refusing stale deployment. Current main is $tip." >&2
    exit 1
  fi
}
require_current_main

PROJECT_NAME="${1:-commandtable}"
R2_BUCKET="commandtable-data"
R2_PUBLIC="https://data.commandtable.win"
WRANGLER="client/node_modules/.bin/wrangler"

# DEPLOY_MODE=full (default) rebuilds and uploads every data file, then the
# client. DEPLOY_MODE=client is for pushes that change only the web client:
# the card data already on R2 stays as it is, and the client is built against
# the card database the last full deploy recorded in deploy/current.json.
DEPLOY_MODE="${DEPLOY_MODE:-full}"
case "$DEPLOY_MODE" in full|client) ;; *) echo "ERROR: DEPLOY_MODE must be full or client"; exit 1 ;; esac
echo "Deploy mode: $DEPLOY_MODE"

export DATA_BASE_URL="${DATA_BASE_URL:-$R2_PUBLIC}"
if [ "$DEPLOY_MODE" = "full" ]; then
  # Every declared locale card-art shard must be present and no stale whole map
  # may ride into dist. External mode: the client reads the shards from R2
  # (DATA_BASE_URL), where the manifest upload loop below puts them.
  bash scripts/lib/require-locale-art-shards.sh external data-files.json client/public

  # The client's service worker caches the card database CacheFirst, so it must
  # be the content-addressed copy from gen-card-data.sh: a plain card-data.json
  # URL kept returning visitors on stale card data after a deploy.
  # Same name gen-card-data.sh writes: the first 16 hex chars of card-data.json's
  # SHA-256. (An earlier `find -regex '...{16}'` never matched with GNU find.)
  CARD_DATA_HASHED="client/public/card-data-$(sha256sum client/public/card-data.json | cut -c1-16).json"
  [ -f "$CARD_DATA_HASHED" ] || { echo "ERROR: $CARD_DATA_HASHED missing; run scripts/gen-card-data.sh"; exit 1; }
  export CARD_DATA_URL="${CARD_DATA_URL:-$R2_PUBLIC/$(basename "$CARD_DATA_HASHED")}"
else
  # The pointer the last full deploy wrote. Missing or unreadable: fail, so the
  # workflow (which checks for it before choosing this mode) never ships a
  # client pointed at the wrong card database.
  POINTER="$(mktemp)"
  "$WRANGLER" r2 object get "$R2_BUCKET/deploy/current.json" --remote --file "$POINTER" >/dev/null
  CARD_DATA_URL="$(jq -r '.card_data_url // empty' "$POINTER")"
  rm -f "$POINTER"
  [ -n "$CARD_DATA_URL" ] || { echo "ERROR: deploy/current.json has no card_data_url; run a full deploy"; exit 1; }
  export CARD_DATA_URL
  echo "Reusing the live card database: $CARD_DATA_URL"
fi
export COVERAGE_DATA_URL="${COVERAGE_DATA_URL:-$R2_PUBLIC/coverage-data.json}"
export COVERAGE_SUMMARY_URL="${COVERAGE_SUMMARY_URL:-$R2_PUBLIC/coverage-summary.json}"
export AUDIO_BASE_URL="${AUDIO_BASE_URL:-$R2_PUBLIC/audio}"
# Per-locale content-i18n sidecars are offloaded to R2 like card-data.json;
# the {lng} template resolves to where the upload loop below PUTs them.
export CARD_DATA_LOCALE_URL_TEMPLATE="${CARD_DATA_LOCALE_URL_TEMPLATE:-$R2_PUBLIC/card-data.{lng}.json}"

# --- Generate lightweight coverage summary for menu page ---
if [ "$DEPLOY_MODE" = "full" ]; then
  echo "Generating coverage summary..."
  jq '{total_cards, supported_cards, coverage_pct, coverage_by_format, token_coverage}' \
    client/public/coverage-data.json > client/public/coverage-summary.json
fi

# Client mode: only the manifest entries committed to the repo (the changelog)
# can have changed; the generated data on R2 is left as the last full deploy
# wrote it.
upload_committed_data() {
  local BRDIR MANIFEST
  BRDIR="$(mktemp -d)"
  MANIFEST="$(mktemp)"
  trap 'rm -rf "$BRDIR" "$MANIFEST"' RETURN
  jq -r '.[]' data-files.json \
    | while IFS= read -r f; do
        if git ls-files --error-unmatch "client/public/$f" >/dev/null 2>&1; then printf '%s\n' "$f"; fi
      done \
    | jq -R . | jq -s . > "$MANIFEST"
  echo "Uploading committed data files: $(jq -r 'join(", ")' "$MANIFEST")"
  bash scripts/lib/upload-data-files.sh "$MANIFEST" client/public "$R2_BUCKET" "$BRDIR" "$WRANGLER"
}

# --- R2 uploads (run in background, parallel to WASM build) ---
upload_to_r2() {
  # Compress into a temp dir, never client/public: a stray .br there would be
  # copied into dist by the later `pnpm build` and shipped to Pages.
  local BRDIR
  BRDIR="$(mktemp -d)"
  trap 'rm -rf "$BRDIR"' RETURN
  # Every data-files.json entry is served from R2 via DATA_BASE_URL; several are
  # over the 25 MiB Workers per-asset limit. Upstream's helper uploads at most 8
  # at a time: ~150 simultaneous puts failed with wrangler "fetch failed".
  # semantic-audit.json is never generated here; combo-table.json is skipped
  # when the Spellbook snapshot is missing from R2.
  #
  # Only files whose SHA-256 differs from the last deploy are uploaded:
  # deploy-manifest.json on R2 records what each deploy uploaded. Files missing
  # locally stay in the list so the helper still fails on a missing required
  # one. FULL_UPLOAD=1 (workflow_dispatch input) uploads everything.
  local WRANGLER=client/node_modules/.bin/wrangler
  local prev="$BRDIR/prev-manifest.json" now="$BRDIR/deploy-manifest.json" todo="$BRDIR/changed-files.json"
  if [ "${FULL_UPLOAD:-0}" = 1 ] || ! "$WRANGLER" r2 object get "$R2_BUCKET/deploy-manifest.json" --pipe --remote > "$prev" 2>/dev/null \
     || ! jq -e 'type == "object"' "$prev" >/dev/null 2>&1; then
    echo '{}' > "$prev"
  fi
  { jq -r '.[]' data-files.json; echo card-data.json; } | while IFS= read -r f; do
    [ -f "client/public/$f" ] && printf '%s\t%s\n' "$f" "$(sha256sum "client/public/$f" | cut -c1-64)"
  done | jq -Rn '[inputs | split("\t") | {(.[0]): .[1]}] | add // {}' > "$now"
  jq -n --slurpfile p "$prev" --slurpfile n "$now" --slurpfile m data-files.json \
    '[$m[0][] | select($n[0][.] == null or $n[0][.] != $p[0][.])]' > "$todo"
  echo "R2 data files changed since last deploy: $(jq length "$todo") of $(jq length data-files.json)"
  BEST_EFFORT_DATA_FILES="semantic-audit.json combo-table.json" \
    bash scripts/lib/upload-data-files.sh "$todo" client/public "$R2_BUCKET" "$BRDIR" "$WRANGLER"
  # card-data.json is not a manifest entry.
  if [ "$(jq -r '."card-data.json"' "$now")" != "$(jq -r '."card-data.json" // ""' "$prev")" ]; then
    brotli -q 9 -c client/public/card-data.json > "$BRDIR/card-data.json.br"
    "$WRANGLER" r2 object put "$R2_BUCKET/card-data.json" \
      --file "$BRDIR/card-data.json.br" --content-type application/json --content-encoding br --remote
    # Content-addressed copy the client fetches: immutable, cached for a year.
    "$WRANGLER" r2 object put "$R2_BUCKET/$(basename "$CARD_DATA_HASHED")" \
      --file "$BRDIR/card-data.json.br" --content-type application/json --content-encoding br \
      --cache-control "public, max-age=31536000, immutable" --remote
  else
    echo "card-data.json unchanged since last deploy; not re-uploaded."
  fi

  # Upload audio files in parallel, skipping existing
  echo "Uploading audio to R2 (skipping existing)..."
  local audio_pids=()
  for f in client/public/audio/music/ct-*.m4a; do
    (
      name=$(basename "$f")
      if curl -sf --head "$R2_PUBLIC/audio/$name" >/dev/null 2>&1; then
        echo "  = $name (exists)"
      else
        echo "  ^ $name (uploading)"
        (cd client && pnpm wrangler r2 object put "$R2_BUCKET/audio/$name" \
          --file "public/audio/music/$name" --content-type audio/mp4 --remote)
      fi
    ) &
    audio_pids+=($!)
  done

  # Wait for all uploads
  for pid in "${audio_pids[@]}"; do
    wait "$pid"
  done
  echo "R2 uploads complete."
  # Record what is now on R2 only after every upload above succeeded.
  "$WRANGLER" r2 object put "$R2_BUCKET/deploy-manifest.json" --file "$now" \
    --content-type application/json --cache-control "no-store" --remote

  # Verify uploads actually reached remote R2 (not local emulator)
  echo "Verifying R2 uploads are accessible..."
  # Read back through the authenticated R2 API, not the public URL: Bot Fight Mode
  # challenges curl from CI runner IPs, which made this check fail on good uploads.
  if ! (cd client && pnpm wrangler r2 object get "$R2_BUCKET/coverage-summary.json" --remote --pipe) >/dev/null 2>&1; then
    echo "ERROR: R2 upload verification failed — coverage-summary.json not accessible at $R2_PUBLIC"
    echo "  Uploads may have gone to local emulator. Ensure --remote flag is present on all r2 object put commands."
    exit 1
  fi
}

echo "Starting R2 uploads (background) and WASM build (foreground)..."
if [ "$DEPLOY_MODE" = "full" ]; then
  upload_to_r2 &
else
  upload_committed_data &
fi
R2_PID=$!

# --- WASM build (foreground) ---
# The deploy workflow restores client/src/wasm from cache when no Rust input
# changed and sets SKIP_WASM_BUILD=true.
if [ "${SKIP_WASM_BUILD:-}" = "true" ] && [ -f client/src/wasm/engine_wasm_bg.wasm ]; then
  echo "Engine WASM unchanged (cache hit); skipping release build."
else
  echo "Building WASM (release)..."
  ./scripts/build-wasm.sh release
fi

# --- Wait for R2 uploads before frontend build ---
wait $R2_PID
echo "All R2 uploads finished."

# --- Engine WASM -> R2 ---
# The engine WASM (~50 MB) is over the 25 MiB per-asset limit for Workers static
# assets. Host it on R2 under a content hash (immutable) and have Vite point the
# wasm-bindgen glue at it instead of bundling it (externalEngineWasm in vite.config.ts).
ENGINE_WASM="client/src/wasm/engine_wasm_bg.wasm"
ENGINE_KEY="wasm/engine_wasm_bg-$(shasum -a 256 "$ENGINE_WASM" | cut -c1-16).wasm"
ENGINE_BR="$(mktemp)"
brotli -q 9 -c "$ENGINE_WASM" > "$ENGINE_BR"
echo "Uploading engine WASM to R2 as $ENGINE_KEY..."
(cd client && pnpm wrangler r2 object put "$R2_BUCKET/$ENGINE_KEY" --file "$ENGINE_BR" \
  --content-type application/wasm --content-encoding br \
  --cache-control "public, max-age=31536000, immutable" --remote)
rm -f "$ENGINE_BR"
export ENGINE_WASM_URL="$R2_PUBLIC/$ENGINE_KEY"

# --- Browser game engines (Digimon, Lorcana, Flesh and Blood, Gundam, SWU, One Piece) -> R2 ---
# The deploy's engine steps (games/<game>/build.mjs --client) leave each bundle
# (Digimon ~17 MB, Lorcana ~8.5 MB, Flesh and Blood ~12 MB, Gundam ~2.5 MB, SWU ~3 MB,
# One Piece ~4 MB)
# in client/public/<game>/. Host them on R2
# like the WASM above (the name carries the upstream commit, so it is immutable)
# and keep only engine.json on the site, pointing at it; each game's worker
# imports from `url` when present.
for GAME_MANIFEST in client/public/{digimon,lorcana,fab,gundam,swu}/engine.json client/public/onepiece/rules-engine.json; do
  GAME="$(basename "$(dirname "$GAME_MANIFEST")")"
  [ -f "$GAME_MANIFEST" ] || continue
  GAME_FILE="$(jq -r .file "$GAME_MANIFEST")"
  GAME_KEY="$GAME/$GAME_FILE"
  GAME_BR="$(mktemp)"
  brotli -q 9 -c "client/public/$GAME/$GAME_FILE" > "$GAME_BR"
  echo "Uploading $GAME engine to R2 as $GAME_KEY..."
  (cd client && pnpm wrangler r2 object put "$R2_BUCKET/$GAME_KEY" --file "$GAME_BR" \
    --content-type text/javascript --content-encoding br \
    --cache-control "public, max-age=31536000, immutable" --remote)
  rm -f "$GAME_BR" "client/public/$GAME/$GAME_FILE"
  jq --arg url "$R2_PUBLIC/$GAME_KEY" '. + {url: $url}' "$GAME_MANIFEST" > "$GAME_MANIFEST.tmp"
  mv "$GAME_MANIFEST.tmp" "$GAME_MANIFEST"
done

# The Flesh and Blood (~3 MB), Gundam (~0.3 MB) and SWU (~2 MB) previews ship a card
# database next to the engine; both carry the upstream commit in their names,
# so both are immutable on R2, and engine.json gains `cardsUrl` alongside `url`.
# One Piece has two: engine.json is the deck builder's card list (TCGCSV step in the
# deploy), rules-engine.json the match engine and its own card records.
for CARDS_MANIFEST in client/public/{fab,gundam,swu,onepiece}/engine.json client/public/onepiece/rules-engine.json; do
  GAME="$(basename "$(dirname "$CARDS_MANIFEST")")"
  [ -f "$CARDS_MANIFEST" ] || continue
  CARDS_FILE="$(jq -r .cards "$CARDS_MANIFEST")"
  CARDS_KEY="$GAME/$CARDS_FILE"
  CARDS_BR="$(mktemp)"
  brotli -q 9 -c "client/public/$GAME/$CARDS_FILE" > "$CARDS_BR"
  echo "Uploading $GAME card database to R2 as $CARDS_KEY..."
  (cd client && pnpm wrangler r2 object put "$R2_BUCKET/$CARDS_KEY" --file "$CARDS_BR" \
    --content-type application/json --content-encoding br \
    --cache-control "public, max-age=31536000, immutable" --remote)
  rm -f "$CARDS_BR" "client/public/$GAME/$CARDS_FILE"
  jq --arg url "$R2_PUBLIC/$CARDS_KEY" '. + {cardsUrl: $url}' "$CARDS_MANIFEST" > "$CARDS_MANIFEST.tmp"
  mv "$CARDS_MANIFEST.tmp" "$CARDS_MANIFEST"
done

# --- Frontend build ---
echo "Building frontend..."
echo "  CARD_DATA_URL=$CARD_DATA_URL"
echo "  COVERAGE_DATA_URL=$COVERAGE_DATA_URL"
echo "  COVERAGE_SUMMARY_URL=$COVERAGE_SUMMARY_URL"
echo "  AUDIO_BASE_URL=$AUDIO_BASE_URL"
(cd client && pnpm build)

# Remove large data/audio files and their compressed variants — served from R2
rm -f client/dist/card-data.json client/dist/card-data.json.br
# Content-addressed copy from gen-card-data.sh (~100 MB); the client fetches CARD_DATA_URL on R2.
rm -f client/dist/card-data-[0-9a-f]*.json client/dist/card-data-[0-9a-f]*.json.br  # not card-data-meta.json
# Locale sidecars (card-data.<lng>.json) — served from R2, strip from bundle.
rm -f client/dist/card-data.??.json client/dist/card-data.??.json.br
# Locale card-art shards are manifest entries: uploaded to R2 above and stripped from dist below.
rm -f client/dist/coverage-data.json client/dist/coverage-data.json.br
rm -f client/dist/coverage-summary.json client/dist/coverage-summary.json.br
rm -f client/dist/audio/music/ct-*.m4a

# --- Deploy ---
# Manifest data files live on R2 (DATA_BASE_URL), not in the Worker bundle.
for key in $(jq -r '.[]' data-files.json); do
  rm -f "client/dist/$key" "client/dist/$key.br"
done

# Fail with the full list rather than wrangler's first offender.
OVERSIZE="$(find client/dist -type f -size +25M)"
if [ -n "$OVERSIZE" ]; then
  echo "ERROR: files over the 25 MiB Workers asset limit:"
  echo "$OVERSIZE"
  exit 1
fi

# Cache headers (Workers static assets honor _headers like Pages did).
cp client/deploy/cloudflare-pages/_headers client/dist/_headers

# Require the build marker and all seven public launch routes before publishing.
node --input-type=module <<'JS'
import { readFileSync } from "node:fs";
const { build } = JSON.parse(readFileSync("client/dist/build.json", "utf8"));
if (!/^[a-f0-9]{7,40}$/.test(build) || !process.env.GITHUB_SHA.startsWith(build)) {
  throw new Error("Unexpected client build identity");
}
const app = readFileSync("client/src/App.tsx", "utf8");
const worlds = readFileSync("client/src/components/hub/hubWorlds.ts", "utf8");
for (const key of ["mtg", "onepiece", "digimon", "lorcana", "fab", "swu", "gundam"]) {
  const row = worlds.split("\n").find(line => line.includes(`key: "${key}"`));
  if (!app.includes(`path="/${key}"`) || !row || !/status: "(openNow|preview)"/.test(row) || /hidden:\s*true/.test(row)) {
    throw new Error(`Missing public game: ${key}`);
  }
}
JS
require_current_main
echo "Deploying web client to the command-table Worker (client/wrangler.jsonc)..."
(cd client && pnpm wrangler deploy)

# Record which card database this full deploy shipped, so a later client-only
# deploy can build against it without regenerating the data.
if [ "$DEPLOY_MODE" = "full" ]; then
  CURRENT="$(mktemp)"
  jq -n --arg url "$CARD_DATA_URL" --arg sha "${GITHUB_SHA:-local}" --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    '{card_data_url: $url, commit: $sha, deployed_at: $at}' > "$CURRENT"
  "$WRANGLER" r2 object put "$R2_BUCKET/deploy/current.json" --file "$CURRENT" \
    --content-type application/json --cache-control "no-store" --remote
  rm -f "$CURRENT"
fi
