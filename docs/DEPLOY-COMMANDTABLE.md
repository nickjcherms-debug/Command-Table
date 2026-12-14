# Deploy Command Table on Cloudflare

[Deploy CommandTable.win](../.github/workflows/commandtable-deploy.yml) runs on code pushes to `main`, on Tuesdays to refresh card data, and on demand from GitHub Actions.

| Service | Configuration | Production destination |
|---|---|---|
| Web client | [`client/wrangler.jsonc`](../client/wrangler.jsonc) | `command-table` Worker serving static assets on `commandtable.win` |
| Card data and engine artifacts | [`scripts/deploy-cf.sh`](../scripts/deploy-cf.sh) | `commandtable-data` R2 bucket on `data.commandtable.win` |
| Lobby and deck services | [`lobby-worker/wrangler.toml`](../lobby-worker/wrangler.toml) | `commandtable-lobby` Worker on `lobby.commandtable.win` |
| Card report triage | [`reports-worker/wrangler.toml`](../reports-worker/wrangler.toml) | `commandtable-reports` Worker on its `workers.dev` hostname |
| Accounts and platform data | [`supabase/`](../supabase/) | The configured Supabase project |

## One-time setup

1. Create the `commandtable-data` bucket in Cloudflare R2 and attach the custom domain `data.commandtable.win`. Set CORS to allow `GET` and `HEAD` from the production web origins. Include `http://localhost:5173` when testing locally against production data.
2. Set the GitHub Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The token needs permission to deploy Workers, write R2 objects, and manage the configured Worker routes and bindings.
3. Run **Deploy CommandTable.win** from Actions to deploy the Workers and publish the initial assets. In the Cloudflare dashboard, attach `commandtable.win` and `www.commandtable.win` to the `command-table` Worker. The lobby custom domain is declared in its Wrangler configuration.
4. For account features, configure Supabase and apply [`schema.sql`](../supabase/schema.sql), [`platform.sql`](../supabase/platform.sql), then [`card_reports.sql`](../supabase/card_reports.sql). Set the GitHub repository variables `SUPABASE_URL` and `SUPABASE_ANON_KEY` for the web build, then redeploy. Card report triage also requires the Worker secret documented in its Wrangler config.
5. For TURN relay, set `TURN_KEY_ID` in the lobby configuration and the `TURN_KEY_API_TOKEN` secret on the lobby Worker.

## What the release publishes

The web job refreshes Magic data from MTGJSON and Scryfall on the weekly run. It reuses cached data and WASM when their inputs match. The release script publishes the web build to the static assets Worker and serves card data, engine WASM, and supported game bundles from R2. The lobby and reports Workers deploy in separate jobs when their inputs change or on manual runs.

The workflow leaves the native WebSocket server and Tauri targets to their own build and release paths. The [Pages artifact preparer](cloudflare-pages-packaging.md) documents a separate delivery option.
