//! "Damage that would be dealt by this creature can't be prevented."
//! (Excruciator, Malignus; Leyline of Punishment, Frenzied Baloth and Questing
//! Beast print the same static.) CR 615.12.
//!
//! Before the fix the line was a one-turn effect that never applied to a
//! permanent's static ability.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::phase::Phase;

const PING: &str = "{T}: This creature deals 2 damage to any target.";
const FOG: &str = "Prevent all damage that would be dealt this turn.";

fn p1_loss(oracle: &str) -> i32 {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let pinger = s
        .add_creature(P0, "Pinger", 1, 1)
        .from_oracle_text(oracle)
        .id();
    let fog = s.add_spell_to_hand_from_oracle(P0, "Fog", true, FOG).id();
    let mut r = s.build();
    let _ = r.cast(fog).resolve();
    r.advance_until_stack_empty();
    let before = r.state().players.iter().find(|p| p.id == P1).unwrap().life;
    let _ = r.activate(pinger, 0).target_player(P1).resolve();
    r.advance_until_stack_empty();
    before - r.state().players.iter().find(|p| p.id == P1).unwrap().life
}

#[test]
fn unpreventable_source_still_deals_damage() {
    let text = format!("Damage that would be dealt by this creature can't be prevented.\n{PING}");
    assert_eq!(p1_loss(&text), 2);
}

#[test]
fn ordinary_source_is_prevented() {
    assert_eq!(p1_loss(PING), 0);
}
