# One Piece Card Game on CommandTable — vertical slice

**Status:** in development; local two-player prototype with Rush, Blocker, and deck text import/export.
**Next engine:** the tcg-engines build in [`games/onepiece`](../../../games/onepiece/README.md) (milestone 2 below) is built and tested in CI. The site still runs the prototype engine this document describes.
**Data:** synthetic fixture catalog only. No Bandai card text or art is bundled. The public production rollout must stay synthetic unless Bandai provides prior consent or an approved feed; “private use” does not describe content delivered to every visitor of commandtable.win.

## Why this boundary

CommandTable's Magic engine is not a rules fit for this game. The One Piece preview therefore owns an independent typed engine and a React display layer, patterned after `games/digimon` and `client/src/games/digimon`. The first slice joins a real deck editor and local match loop around one card catalog contract. It demonstrates core rules using invented, effectless cards and does not claim full card support or tournament certification.

Bandai's website terms reserve rights to published content and prohibit uses beyond personal use or applicable legal exceptions without prior consent. We have not found an approved card-data feed or permission grant. `vegapull` can extract the official list, but its GPL license only covers the scraper; it cannot grant rights to the card data. Consequently this slice does not ingest Bandai card text/images. A later catalog provider must be approved before supplying official content.

## Supported in the vertical slice

- Constructed list rules: one Leader; 50 Character/Event/Stage main-deck slots; same-color identity as Leader; maximum four copies by card number across printings; fixed 10 DON!! deck. Deck legality is separate from local-engine coverage.
- Start match, opening hand of five, one whole-hand mulligan per player, Life setup based on the Leader, deterministic seeded shuffle.
- Refresh, Draw (first player skips first-turn draw), DON!! growth (first player's first DON!! phase adds one; normal phases add two), Main, End. First player cannot battle on first turn.
- Play effectless Character fixture cards and keyword fixtures, pay DON!!, attach DON!! for +1000 turn power, use Rush, attack with Leaders or Characters at the opposing Leader or a rested Character, resolve Blocker and Counter windows, resolve comparison and Life damage/K.O., win at zero Life, lose when unable to draw.
- Search card number/name/effect text/keywords, filter by card type and color, import/export a text deck list, persist the working deck locally, and report import line errors.
- Two-player same-device local table with the other hand concealed while a player is taking actions.

Trigger resolution, Stage/Event play and effects, the broader keyword set, general card effects, AI, online play, deck cloud sync, and official card-content ingestion are not implemented yet. The local engine only allows Character fixtures with no full text-effect records, and only the implemented Rush and Blocker keywords are active.

## Engine contract

`data/catalog.ts` is the current fixture provider. A future approved provider should supply normalized `CardDefinition` values, stable card numbers, effect representations, and source provenance. The builder can validate legal lists that the current local engine cannot play; it reports unsupported playtest cards separately. The engine owns deck validation, legal action generation, game state changes, phase automatic processing, attack/Blocker/Counter resolution, and event history. React displays snapshots and submits engine legal actions; it must not reproduce rule calculations.

The first integration remains local and does not change multiplayer protocol IDs. When online play is designed, use a host-authoritative state machine and version its action/state protocol before wiring lobbies.

## Source references

- [Bandai official card database](https://en.onepiece-cardgame.com/cardlist/)
- [Bandai comprehensive rules](https://en.onepiece-cardgame.com/pdf/rule_comprehensive.pdf?20251017=#page=12)
- [Bandai official tournament rules](https://en.onepiece-cardgame.com/pdf/tournament_rules_manual.pdf?20251017=#page=11)
- [Bandai website terms of use](https://www.bandai.co.jp/en/site/notice/)
- [Existing CommandTable Digimon integration plan](../digimon/PLAN.md)
- [TheCardGoat TCG Engines (MIT code license; separate card-data rights still require review)](https://github.com/TheCardGoat/tcg-engines)
- [vegapull data and license evaluation (third-party)](https://github.com/corycunanan/optcg-sim/blob/main/docs/architecture/DATA-PIPELINE.md)

## Rollout milestones

1. **Catalog approval:** obtain a written permission or approved feed for card records and images; otherwise keep official content out and direct users to Bandai's database. Include update cadence, regional card-number provenance, and terms in the provider contract.
2. **Rules foundation:** evaluate the MIT-licensed [TheCardGoat TCG Engines One Piece workspace](https://github.com/TheCardGoat/tcg-engines/tree/main/submodules/one-piece) as the production rules runtime. Its public module exposes commands, legal-command generation, replay, seat projections, resolution prompts, and automation. Review and pin only engine/runtime code; treat its separate card package and bundled card records as unapproved until their content rights are cleared. If integration is rejected after a focused conformance review, continue the isolated CommandTable Worker engine. Track supported card/effect coverage and validate each supported category.
3. **Playable card pool:** import only approved records, then incrementally mark cards playable when their full text has an implemented effect representation. Deck legality remains current-format data, independent of the ability interpreter.
4. **Online rooms:** connect the session API to CommandTable's existing host-authoritative peer rooms, with seat-filtered views, reconnect/replay, protocol versioning, and multiplayer abuse tests.
5. **Release validation:** verify deck restrictions and ban lists by region/format/effective date, replay representative fixtures against Bandai rules, complete all supported locales, and label unsupported card records before promoting the hub tile from Preview.
