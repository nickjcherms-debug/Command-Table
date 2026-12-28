//! "Whenever this creature becomes the target of a spell you control, draw a
//! card." (Stormchaser Drake; Illuminator Virtuoso, Reality Smasher and Swarm
//! Shambler print the same controller qualifier.) CR 115.1 + CR 603.2.
//!
//! Before the fix any spell targeting the creature triggered it.

use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;
use engine::types::player::PlayerId;

const DRAKE: &str =
    "Flying\nWhenever this creature becomes the target of a spell you control, draw a card.";
const PUMP: &str = "Target creature gets +1/+1 until end of turn.";

fn library_size(r: &GameRunner, player: PlayerId) -> usize {
    r.state().library_of(player).len()
}

fn drake_targeted_by(caster: PlayerId) -> (usize, usize) {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    s.with_library_top(P0, &["Top One", "Top Two"]);
    let drake = s
        .add_creature(P0, "Stormchaser Drake", 1, 1)
        .from_oracle_text(DRAKE)
        .id();
    let pump = s
        .add_spell_to_hand_from_oracle(caster, "Pump", true, PUMP)
        .id();
    let mut r = s.build();
    if caster == P1 {
        r.state_mut().priority_player = P1;
        r.state_mut().waiting_for = WaitingFor::Priority { player: P1 };
    }
    let before = library_size(&r, P0);
    let _ = r.cast(pump).target_object(drake).resolve();
    r.advance_until_stack_empty();
    (before, library_size(&r, P0))
}

#[test]
fn stormchaser_drake_draws_for_its_controllers_spell() {
    let (before, after) = drake_targeted_by(P0);
    assert_eq!(
        after + 1,
        before,
        "your own spell targeting it draws a card"
    );
}

#[test]
fn stormchaser_drake_ignores_an_opponents_spell() {
    let (before, after) = drake_targeted_by(P1);
    assert_eq!(after, before, "an opponent's spell doesn't trigger it");
}
