# Lorcana engine audit (CR 2.3.0)

Audited 2026-12-14 against Comprehensive Rules 2.3.0 (effective 2026-10-16).
Engine: [TheCardGoat/tcg-engines](https://github.com/TheCardGoat/tcg-engines)
`6de59de1c203` ("Public sync 2026-W41", 2026-10-09), MIT.

**Result: passes. Wrap it.** All 16 CommandTable conformance tests pass, the
engine's own AI finishes games to a 20-lore win in Node and in Chromium, and the
browser bundle is 8.4 MB (Digimon's is 17 MB).

## What was checked

| Area | Finding |
| --- | --- |
| License | MIT; the bundle carries the license in its header |
| Size | Engine about 147,000 lines, card definitions about 715,000 lines, TypeScript |
| Upstream tests | Engine: 1,371 pass, 2 fail (server seat admission, a discard-choice ownership case). Sets 13–14 cards: 3,311 pass, 2 fail |
| Card coverage | All 14 main sets have definitions: 3,379 definition files including alternate printings; set 14 (Hyperia City) has 207 |
| CR 2.3 ink drops (1.13) | Implemented (`inkDrops` state, payment with ink drops, set 14 cards) |
| CR 2.3 Adventurous (8.16) | Behaviour implemented under the pre-2.3 name "must quest if able"; ending the turn is blocked correctly (conformance test). The keyword isn't shown by that name |
| The bag (7.7) | Implemented with a `resolveBag` move and auto-drain for the acting player |
| Pods (CR 9) | The test harness supports extra players; not yet conformance-tested |
| AI | Built-in deck-aware planner (`takeAutomatedActionForCurrentActor`) |
| Browser bundling | esbuild, no Node shims needed |

## Gaps and how they're handled

1. **AI concedes on an optional choice with no legal picks.** Example: Ariel -
   Spectacular Singer looks at four cards and finds no song. The rules engine
   resolves it fine; the planner offers no move and then concedes. `overlay/entry.ts`
   (`aiStep`) resolves that bag effect with nothing chosen (CR 1.2.3). AI-only.
2. **Upstream rules are dated 2026-W41**, a week before CR 2.3 took effect.
   Untested 2.3 changes: 6.7.9 (enters-play statics), 8.1.2 (keyword stacking),
   6.7.6.1 (multi-part each-player effects). Listed in `rules.json` `openItems`.
3. **Matches aren't reproducible from a seed alone**: card instance ids come
   from `Math.random`. Online play is host-authoritative, so this only matters
   for replays; the match log should record the instance ids.
4. **Card images are empty in upstream data** (`imageUrl: ""`). Each card has
   its Lorcast id, so images come from the Lorcast data import.

## Not checked yet

Locations and moving (4.7), Boost (8.4), Vanish (8.14), Sing Together (8.12),
Support (8.13), floating and delayed triggers (6.2.7), replacement effects (6.5)
and multiplayer turn order (9.2). They are the next conformance tests to write.
