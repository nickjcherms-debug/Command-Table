#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# r2.dev does not compress on the fly; we pre-compress every uploaded JSON with
# brotli and store Content-Encoding: br (consumers fetch via browser/Bun fetch,
# which decodes transparently). Fail early if brotli is missing.
command -v brotli >/dev/null || { echo "ERROR: brotli required (brew install brotli)"; exit 1; }

# Every declared locale card-art shard must be present and no stale whole map
# may ride into dist. External mode: the client reads the shards from R2
# (DATA_BASE_URL), where the manifest upload loop below puts them.
bash scripts/lib/require-locale-art-shards.sh external data-files.json client/public

PROJECT_NAME="${1:-commandtable}"
R2_BUCKET="commandtable-data"
R2_PUBLIC="https://data.commandtable.win"

export DATA_BASE_URL="${DATA_BASE_URL:-$R2_PUBLIC}"
export CARD_DATA_URL="${CARD_DATA_URL:-$R2_PUBLIC/card-data.json}"
export COVERAGE_DATA_URL="${COVERAGE_DATA_URL:-$R2_PUBLIC/coverage-data.json}"
export COVERAGE_SUMMARY_URL="${COVERAGE_SUMMARY_URL:-$R2_PUBLIC/coverage-summary.json}"
export AUDIO_BASE_URL="${AUDIO_BASE_URL:-$R2_PUBLIC/audio}"
# Per-locale content-i18n sidecars are offloaded to R2 like card-data.json;
# the {lng} template resolves to where the upload loop below PUTs them.
export CARD_DATA_LOCALE_URL_TEMPLATE="${CARD_DATA_LOCALE_URL_TEMPLATE:-$R2_PUBLIC/card-data.{lng}.json}"

DEPLOY_CACHE=".deploy-cache"
touch "$DEPLOY_CACHE"

# --- Generate lightweight coverage summary for menu page ---
echo "Generating coverage summary..."
jq '{total_cards, supported_cards, coverage_pct, coverage_by_format, token_coverage}' \
  client/public/coverage-data.json > client/public/coverage-summary.json

# --- R2 uploads (run in background, parallel to WASM build) ---
upload_to_r2() {
  # Compress into a temp dir, never client/public: a stray .br there would be
  # copied into dist by the later `pnpm build` and shipped to Pages.
  local BRDIR
  BRDIR="$(mktemp -d)"
  trap 'rm -rf "$BRDIR"' RETURN
  # Upload JSON data files in parallel, skipping unchanged
  local json_pids=()
  # Every data-files.json entry (plus the main card-data.json) is served from R2
  # via DATA_BASE_URL; several are over the 25 MiB Workers per-asset limit.
  for key in card-data.json $(jq -r '.[]' data-files.json); do
    file="public/$key"
    if [ ! -f "client/$file" ]; then
      echo "  - $key (not generated, skipped)"
      continue
    fi
    (
      # The -br9 tag suffix versions the cache on encoding: a pre-existing entry
      # recorded as a bare md5 (uncompressed upload) won't match, so the file is
      # re-uploaded compressed exactly once, then stays cached.
      local_tag="$( (md5 -q "client/$file" 2>/dev/null || md5sum "client/$file" | cut -d" " -f1) )-br9"
      cached_tag=$(grep "^$key:" "$DEPLOY_CACHE" 2>/dev/null | cut -d: -f2 || true)
      if [ "$local_tag" = "$cached_tag" ]; then
        echo "  = $key (unchanged)"
      else
        echo "  ^ $key (compress + upload)"
        brotli -q 9 -c "client/$file" > "$BRDIR/$key.br"
        (cd client && pnpm wrangler r2 object put "$R2_BUCKET/$key" \
          --file "$BRDIR/$key.br" --content-type application/json --content-encoding br --remote)
        # Record the tag in a private per-key file instead of editing
        # $DEPLOY_CACHE here. Every entry in this loop runs in its own
        # background subshell, so a read-modify-write through one shared
        # "$DEPLOY_CACHE.tmp" path drops entries whenever two workers interleave:
        # both read the old cache, both write the same temp name, and the last
        # `mv` wins. The merge after the wait loop is the single writer.
        echo "$key:$local_tag" > "$BRDIR/$key.cachetag"
      fi
    ) &
    json_pids+=($!)
  done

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
  for pid in "${json_pids[@]}" "${audio_pids[@]}"; do
    wait "$pid"
  done
  echo "R2 uploads complete."

  # Fold the workers' recorded tags into $DEPLOY_CACHE. Every worker has exited
  # by now, so this is the only process touching the file — the read-modify-write
  # below is safe here in a way it was not inside the loop.
  for tagfile in "$BRDIR"/*.cachetag; do
    [ -e "$tagfile" ] || continue          # no glob match => nothing was uploaded
    tag_entry=$(cat "$tagfile")
    grep -v "^${tag_entry%%:*}:" "$DEPLOY_CACHE" > "$DEPLOY_CACHE.tmp" 2>/dev/null || true
    echo "$tag_entry" >> "$DEPLOY_CACHE.tmp"
    mv "$DEPLOY_CACHE.tmp" "$DEPLOY_CACHE"
  done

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
upload_to_r2 &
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

echo "Deploying web client to the command-table Worker (client/wrangler.jsonc)..."
(cd client && pnpm wrangler deploy)
