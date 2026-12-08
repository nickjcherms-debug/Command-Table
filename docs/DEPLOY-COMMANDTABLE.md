# Deploying CommandTable.win on Cloudflare

One-time setup, then `.github/workflows/commandtable-deploy.yml` deploys on every push to `main` and daily.

## 1. R2 bucket for card data

1. Cloudflare dashboard → **R2** → **Create bucket** → name it `commandtable-data`.
2. Bucket → **Settings** → **Custom Domains** → add `data.commandtable.win`.
3. Bucket → **Settings** → **CORS policy**:

```json
[
  {
    "AllowedOrigins": ["https://commandtable.win", "https://www.commandtable.win", "http://localhost:5173"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 86400
  }
]
```

## 2. Pages project for the web client

1. **Workers & Pages** → **Create** → **Pages** → **Upload assets** (direct upload) → project name `commandtable`. The workflow uploads the build, so don't connect Git here.
2. Project → **Custom domains** → add `commandtable.win` (and `www.commandtable.win` if you want it).

## 3. Lobby Worker

Nothing to click. The first workflow run creates the `commandtable-lobby` Worker and its `lobby.commandtable.win` custom domain (`lobby-worker/wrangler.toml`). Optional TURN relay for strict NATs: `npx wrangler secret put TURN_KEY_API_TOKEN` and set `TURN_KEY_ID`.

## 4. GitHub secrets

Create an API token (**My Profile → API Tokens → Create Token → Custom**) with:

- Account → **Cloudflare Pages** → Edit
- Account → **Workers R2 Storage** → Edit
- Account → **Workers Scripts** → Edit
- Account → **Workers KV Storage** → Edit
- Zone (`commandtable.win`) → **Workers Routes** → Edit, **DNS** → Edit

Then in GitHub: **Settings → Secrets and variables → Actions**:

- `CLOUDFLARE_API_TOKEN`: the token above
- `CLOUDFLARE_ACCOUNT_ID`: from the Cloudflare dashboard sidebar

## 5. First deploy

**Actions → Deploy CommandTable.win → Run workflow.** A cold run takes about an hour (compiling the engine and building card data); later runs reuse the Rust cache.

## Card updates

The daily run re-downloads MTGJSON (Oracle text, rulings, legalities) and Scryfall (images, printings, sets), rebuilds the card database, and uploads it to R2. New sets appear without a code change. Cards whose abilities use a clause the parser doesn't support yet still load and are flagged in the deck builder's coverage view.

## Not deployed

- The Rust dedicated server (`crates/phase-server`) can't run on Cloudflare. Online play uses peer-to-peer rooms brokered by the Worker.
- Desktop/mobile apps (`client/src-tauri`) still carry the upstream app identifier (`rs.phase.app`) and updater key. Change the identifier and generate your own updater signing key before publishing desktop builds.
