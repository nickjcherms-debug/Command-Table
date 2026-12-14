# Games

The [game-selection hub](../client/src/platform/routes/HubPage.tsx) links to each game's available features and shows which games are previews. Each game owns its route screens and its rules engine owns play decisions.

| Game | Client | Rules and data | Verification |
|---|---|---|---|
| Magic: The Gathering | [Play, deck building, draft, and tournament routes](../client/src/games/mtg/routes/) from `/mtg` | [Rust engine](../crates/engine/), [Oracle parser](../crates/phase-parser/), [AI](../crates/phase-ai/), and [browser WASM](../crates/engine-wasm/). Card data comes from MTGJSON and Scryfall. | [Rust and frontend PR checks](../.github/workflows/pr-checks.yml) |
| Digimon | [Play and deck routes](../client/src/games/digimon/routes/) at `/digimon` and `/digimon/decks` | [Pinned Aegis browser build](digimon/README.md), including its deck and card APIs | [Digimon engine workflow](../.github/workflows/digimon-engine.yml) |
| Lorcana | [Play preview](../client/src/games/lorcana/routes/) at `/lorcana` | [Pinned Lorcana browser build](lorcana/README.md) from TheCardGoat's engine | [Lorcana engine workflow](../.github/workflows/lorcana-engine.yml) |
| One Piece | [Play and deck preview](../client/src/games/onepiece/routes/) at `/onepiece` | [TypeScript rules worker](../client/src/games/onepiece/engine/) and [catalog and deck import](../client/src/games/onepiece/data/) built with the client | [Frontend PR checks](../.github/workflows/pr-checks.yml) |

[Repository guide](../docs/REPOSITORY.md)
