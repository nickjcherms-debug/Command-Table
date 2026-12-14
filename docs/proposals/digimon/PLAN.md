# Digimon on Command Table: plan

**Status:** milestones 1–2 merged (#45, #48); milestone 3 in review. **Engine:** [Aegis](https://github.com/vinicius3333/aegis-digimon-tcg)
(MIT), adopted instead of a new Rust engine. **Rules reference:** Digimon Card Game
Comprehensive Rules Manual, Ver. 4.4 (2026-11-20).

## Goal

Make Digimon the second playable world on the hub, with the four modes Magic has:
online 1v1 with friends, play against the AI, a deck builder with import, and
same-device practice. Members, friends, presence and match history are shared
with Magic.

## Why adopt Aegis

A Command Table engine in Rust would follow Magic's architecture, but it would take
months before most of the roughly 4,500 cards work. Aegis already implements the
comprehensive rules and every card as a module, includes a bot and deck
validation, is MIT-licensed, and is updated daily. Aegis's server is Node and
Colyseus, which Command Table can't host on Cloudflare. Its engine, though, is plain
TypeScript. Milestone 1 shows it runs in the browser with a thin set of shims.

This follows the pattern the repo already uses for Magic. Upstream code is pinned
and taken in on a schedule, and Command Table's own changes stay in a small,
separate layer.

## Architecture

```
games/digimon/               build of the pinned Aegis engine for the browser
  aegis.json                 pinned upstream commit
  build.mjs                  fetch -> install -> bundle (esbuild) -> smoke test
  overlay/                   entry API + browser replacements for server-only modules
  shims/                     Node built-ins and globals for the browser
client/src/games/digimon/    (M2+) routes, table, HUD, deck builder
```

- **Where rules run.** In a Web Worker in the browser, the same place Magic's WASM
  engine runs. Practice and AI games are fully local.
- **Online play.** The host's browser is authoritative. Guests send intents over the
  existing member-only peer-to-peer rooms and receive seat-filtered state, which
  Aegis already produces per seat. No new server is needed.
- **Display only.** The client renders the engine's state and sends intents. All
  rules decisions stay in the engine, as `CLAUDE.md` requires for Magic.
- **Card data and images.** Card data comes from the pinned Aegis build. Images load
  at runtime from the official card list and are never bundled or committed.

## Milestones

| # | Milestone | Delivers |
|---|---|---|
| 1 | Engine in the browser (merged, #45) | Pinned Aegis build, browser shims, `playBotMatch` smoke match in Chromium, CI job |
| 2 | Session API + local table (merged, #48) | `createSession` / seat view / legal actions / intents in a Web Worker; `/digimon` route; same-device practice and **vs AI** on a first table |
| 3 | Table and HUD (merged, #49) | Board per the hub design: memory gauge, breeding area, security, trash; digivolution stacks per **#38**; attack, block and counter prompts; effect choices; animations |
| 4 | Decks (#65) | Card search with images, deck builder with Aegis's validator, import and export (text lists and Tabletop Simulator codes), saved decks synced with the member backup |
| **5** | **Online 1v1** (in review) | Room codes over the existing peer-to-peer rooms (host runs the engine; guest sees only its own seat), reconnect with the same code, match history recorded as `digimon` (online and vs AI), presence "in a Digimon match" from every page |
| **6** | **Live on the hub** (in review) | Digimon tile is a live game (Open now → Open the table), "Preview" labels removed, weekly Aegis pin-bump PR (`aegis-sync.yml`) like the phase-rs sync, deploy serves the engine bundle from R2 |

Each milestone is its own pull request and is playable or testable on its own.

## Risks

- **Async scopes** (`games/digimon/README.md`, Known limits). Milestone 2 adds
  differential tests that replay Aegis's own conformance scenarios through the
  browser bundle and compare the results to Node.
- **Upstream churn.** Aegis merges many changes a day. The pin plus the smoke job
  keeps bumps deliberate. If its internal module paths change, only `overlay/`
  breaks.
- **IP.** Card text and art are Bandai's. The site stays private (invite-only) and
  non-commercial, the same posture as Magic under the WotC Fan Content Policy.
