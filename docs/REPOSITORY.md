# Repository guide

Command Table uses one repository for the web client, game engines, and services. Shared changes to the lobby protocol, browser bindings, or deployment can be reviewed together.

| Area | Path | Contents |
|---|---|---|
| Magic rules and runtime | [`crates/`](../crates/) | Rules, parsing, AI, native server, and WASM. The Cargo workspace and lockfile live at the root. |
| Product client | [`client/`](../client/) | The React router, shared components and adapters, PWA, translations, and web Worker configuration. |
| Platform routes | [`client/src/platform/routes/`](../client/src/platform/routes/) | The game-selection hub, member administration, and desktop handoff. |
| Game routes and engine integrations | [`client/src/games/`](../client/src/games/) and [`games/`](../games/README.md) | Each game owns its screens under `client/src/games/<game>/routes/`. Standalone engine builds and pins live under root `games/`. |
| Multiplayer and reports | [`lobby-worker/`](../lobby-worker/) and [`reports-worker/`](../reports-worker/) | Separate Cloudflare Worker entry points. The lobby's broker WASM uses the Rust lobby broker crate. |
| Accounts and persistence | [`supabase/`](../supabase/) | SQL for deck sync, accounts, invitations, social data, and card reports, with database behavior tests. |
| Protocol versions | [`protocol/`](../protocol/) | Baseline and append-only changes used to generate Rust and TypeScript protocol versions. |
| Data and release tooling | [`data/`](../data/), [`scripts/`](../scripts/), and [`.github/workflows/`](../.github/workflows/) | Card-data inputs, generation, verification, upstream sync, and deployment. The [data manifest](../data-files.json) lists release data files. |
| Native and alternate delivery | [`crates/phase-server/`](../crates/phase-server/), [`client/src-tauri/`](../client/src-tauri/), [`packaging/`](../packaging/), and [Pages packaging](cloudflare-pages-packaging.md) | Native WebSocket server, desktop/mobile target, packaging assets, and a separate Pages artifact preparer. The production web release is described in the [deployment guide](DEPLOY-COMMANDTABLE.md). |

## Where new work belongs

- Put platform-wide screens under `client/src/platform/routes/`. Put each game's play, deck building, and other screens under its own `routes/` folder. [App.tsx](../client/src/App.tsx) registers the public URLs and the layouts that wrap them.
- Put a separately built engine's pin, build script, and patches in `games/<game>/`. Keep client-built engines with their game until they need an independent build or release.
- Place Worker-specific code and tests beside that Worker's entry point. Keep shared broker changes with the Rust broker and protocol registry.
- Keep fixtures with the code that consumes them. Publish generated release data and engine binaries through [the existing R2 workflow](DEPLOY-COMMANDTABLE.md).

## Moving files

The [Phase sync script](../scripts/upstream-sync.sh) uses the [source layout mapping](../scripts/phase-source-layout.py) for both upstream revisions before generating a three-way patch. Phase pages land in Magic's routes by default. The hub, member admin, and desktop handoff land in platform routes. The mapping also rewrites static relative source references and test filenames for the moved pages. True content overlaps can still require manual conflict resolution.

For future cleanup, inventory a candidate's callers in CI, Cargo manifests, Vite, Tilt, and the deployment scripts before moving it. Review moves independently of behavior changes. For an upstream-managed move, replay a sync in a disposable checkout and compare the applied and skipped paths before and after the move. Keep the app build, protocol check, and affected game or Worker checks in the verification for that move.

## Entry points

| Task | Entry point |
|---|---|
| Run the web app locally | [Setup in the README](../README.md#running-it-yourself) |
| Check a PR or sync branch | [PR workflow](../.github/workflows/pr-checks.yml), which checks the web routes, Phase path translation, and protocol history |
| Refresh Phase or Aegis | [Phase sync workflow](../.github/workflows/upstream-sync.yml) and [Aegis sync workflow](../.github/workflows/aegis-sync.yml) |
| Publish the web app and services | [Deployment guide](DEPLOY-COMMANDTABLE.md) |
