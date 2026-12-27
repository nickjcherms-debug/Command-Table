//! Runtime tests for an untargeted damage-prevention shield scoped to a group of
//! sources (CR 615.1a).
//!
//! Luminesce: "Prevent all damage that black sources and red sources would deal
//! this turn." Damage from a red source is prevented; damage from a green
//! source still happens. Before the fix the source group was dropped, so the
//! shield prevented ALL damage dealt this turn.

use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::mana::ManaColor;
use engine::types::phase::Phase;
use engine::types::player::PlayerId;

const LUMINESCE: &str =
    "Prevent all damage that black sources and red sources would deal this turn.";
const BOLT: &str = "This spell deals 2 damage to target player.";

fn life(runner: &GameRunner, player: PlayerId) -> i32 {
    runner
        .state()
        .players
        .iter()
        .find(|p| p.id == player)
        .unwrap()
        .life
}

/// Luminesce resolves, then a `color` spell deals 2 damage to P1. Returns P1's loss.
fn damage_after_luminesce(color: ManaColor) -> i32 {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let luminesce = s
        .add_spell_to_hand_from_oracle(P0, "Luminesce", true, LUMINESCE)
        .id();
    let bolt = s
        .add_spell_to_hand_from_oracle(P0, "Bolt", true, BOLT)
        .with_color(vec![color])
        .id();
    let mut runner = s.build();
    runner.cast(luminesce).resolve();
    let before = life(&runner, P1);
    runner.cast(bolt).target_player(P1).resolve();
    before - life(&runner, P1)
}

/// CR 615.1a: a red source is in the shield's group — its damage is prevented.
/// Reverting the source-group reader leaves this passing only by accident of the
/// over-broad shield, so it is paired with the green test below.
#[test]
fn luminesce_prevents_damage_from_a_red_source() {
    assert_eq!(damage_after_luminesce(ManaColor::Red), 0);
}

/// CR 615.1a: a green source is outside the group — its damage is dealt.
/// Reverting the fix (shield with no source filter) prevents this damage too.
#[test]
fn luminesce_lets_damage_from_a_green_source_through() {
    assert_eq!(damage_after_luminesce(ManaColor::Green), 2);
}
