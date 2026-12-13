# Digimon engine (browser build of Aegis)

Command Table's Digimon Card Game rules engine is [Aegis](https://github.com/vinicius3333/aegis-digimon-tcg)
(MIT, © Vinícius Luiz). Aegis is a complete engine with its own card modules,
a deck validator and a bot. This folder builds it for the browser so it can run in
the client the way Magic's WASM engine does, without a game server.

Nothing from Aegis is committed here. `aegis.json` pins the commit, and
`build.mjs` fetches it, installs it and bundles it.

```bash
cd games/digimon && pnpm install          # build tools only
node games/digimon/build.mjs              # -> games/digimon/dist/digimon-engine.js
node games/digimon/build.mjs --smoke      # ...and play one AI-vs-AI match in Chromium
```

The first run fetches Aegis into `games/digimon/.aegis/` and installs its
dependencies (about a minute). Later runs reuse that folder until the pin changes.

## What the build changes

Aegis's engine runs on Node. The bundle keeps all of its rules and card code and
replaces only the server plumbing.

| Upstream | Browser build |
|---|---|
| `node:crypto` SHA-256 / HMAC (seeded shuffles) | `@noble/hashes`, byte-identical digests (`shims/node.mjs`) |
| `node:async_hooks` `AsyncLocalStorage` | a synchronous scope stack (see Known limits) |
| `Buffer`, `process`, timer `unref()` | globals from `shims/globals.mjs` |
| bot search in a `worker_threads` pool | runs on the calling thread (`overlay/runLiveSearchInThread.ts`); the client runs the whole engine in a Web Worker |
| engine fingerprint hashed from source files | the pinned commit (`overlay/getEngineCodeFingerprint.ts`) |
| file logs, replay files | no-ops |
| `uWebSockets.js` (game server only) | a local stub, so installs don't fetch it |

`overlay/entry.ts` is the bundle's public API. Today it exposes `playBotMatch`
(a complete AI-vs-AI match) and `engineInfo`. The playable session API comes in
milestone 2 (see `docs/proposals/digimon/PLAN.md`).

## Taking upstream changes

Change `commit` in `aegis.json` to a newer Aegis commit and run
`node games/digimon/build.mjs --smoke`. The **Digimon engine** workflow runs the
same check on every pull request that touches this folder.

## Known limits

- **Async scopes.** Browsers have no `AsyncLocalStorage`, so the shim keeps scopes on a
  synchronous stack. A scope set around an `await` does not follow the continuation.
  Matches play through correctly (the smoke match does), but milestone 2 must test
  continuous effects that span awaited steps against upstream's results.
- **Bundle size.** About 17 MB minified (2 MB gzipped), mostly card modules and card
  data. The client will load it lazily, only on the Digimon routes.
- **Card text and art** belong to Bandai. They are not part of Aegis's MIT license
  and are not bundled. Card images are loaded at runtime, as Magic's are from Scryfall.
