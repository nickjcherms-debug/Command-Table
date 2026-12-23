# Games

The [React client](../client/src/) owns routing and presentation. Each game's rules engine owns play decisions. The [hub](../client/src/pages/HubPage.tsx) links to the games and shows which ones are previews.

| Game | Client | Rules and data | Verification |
|---|---|---|---|
| Magic: The Gathering | [Pages](../client/src/pages/), [game UI](../client/src/game/), and [engine adapters](../client/src/adapter/) | [Rust engine](../crates/engine/), [Oracle parser](../crates/phase-parser/), [AI](../crates/phase-ai/), and [browser WASM](../crates/engine-wasm/). Card data comes from MTGJSON and Scryfall. | [Rust and frontend PR checks](../.github/workflows/pr-checks.yml) |
| Digimon | [Client and worker adapter](../client/src/games/digimon/) at `/digimon` | [Pinned Aegis browser build](digimon/README.md), including its deck and card APIs | [Digimon engine workflow](../.github/workflows/digimon-engine.yml) |
| Lorcana | [Client and worker adapter](../client/src/games/lorcana/) at `/lorcana` | [Pinned Lorcana browser build](lorcana/README.md) from TheCardGoat's engine | [Lorcana engine workflow](../.github/workflows/lorcana-engine.yml) |
| One Piece | [Preview](../client/src/games/onepiece/OnePiecePage.tsx) at `/onepiece` | [TypeScript rules worker](../client/src/games/onepiece/engine/) and [catalog and deck import](../client/src/games/onepiece/data/) built with the client. Its replacement, a [pinned One Piece browser build](onepiece/README.md) from TheCardGoat's engine, is built and tested but not on the site yet | [Frontend PR checks](../.github/workflows/pr-checks.yml), [One Piece engine workflow](../.github/workflows/onepiece-engine.yml) |
| Flesh and Blood | [Client and worker adapter](../client/src/games/fab/) at `/fab` | [Pinned Flesh and Blood browser build](fab/README.md) from TheCardGoat's engine, with its card database | [Flesh and Blood engine workflow](../.github/workflows/fab-engine.yml) |
| Gundam | [Client and worker adapter](../client/src/games/gundam/) at `/gundam` | [Pinned Gundam browser build](gundam/README.md) from TheCardGoat's engine, with its card database | [Gundam engine workflow](../.github/workflows/gundam-engine.yml) |
| Star Wars: Unlimited | [Client and worker adapter](../client/src/games/swu/) at `/swu` | [Pinned forceteki build](swu/README.md) from Karabast's engine, with random AI-vs-AI matches | [SWU engine workflow](../.github/workflows/swu-engine.yml) |

[`registry.json`](registry.json) lists all seven games, where each publishes its official rules, and where its cards and engine come from. The weekly [Game rules watch](../.github/workflows/game-rules-watch.yml) opens a PR when a rules document changes; engines are never changed automatically.

[Repository guide](../docs/REPOSITORY.md)
