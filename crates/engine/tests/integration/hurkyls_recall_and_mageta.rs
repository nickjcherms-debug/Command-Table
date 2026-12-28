//! Hurkyl's Recall — "Return all artifacts target player owns to their hand."
//! (CR 108.3 + CR 115.1: only the target player's artifacts.)
//! Mageta the Lion — "Destroy all creatures except for Mageta." (CR 201.5.)
//!
//! Before the fix Hurkyl's Recall returned every artifact and Mageta destroyed
//! itself too.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::phase::Phase;
use engine::types::zones::Zone;

#[test]
fn hurkyls_recall_returns_only_the_target_players_artifacts() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(
            P0,
            "Hurkyl's Recall",
            true,
            "Return all artifacts target player owns to their hand.",
        )
        .id();
    let theirs = s.add_artifact_from_oracle(P1, "Their Rock", "").id();
    let mine = s.add_artifact_from_oracle(P0, "My Rock", "").id();
    let mut r = s.build();
    let _ = r.cast(spell).target_player(P1).resolve();
    r.advance_until_stack_empty();
    assert_eq!(r.state().objects[&theirs].zone, Zone::Hand);
    assert_eq!(r.state().objects[&mine].zone, Zone::Battlefield);
}

#[test]
fn mageta_destroys_every_creature_but_itself() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let mageta = s
        .add_creature(P0, "Mageta the Lion", 3, 3)
        .from_oracle_text("{T}: Destroy all creatures except for Mageta.")
        .id();
    let other = s.add_creature(P1, "Bear", 2, 2).id();
    let mut r = s.build();
    let _ = r.activate(mageta, 0).resolve();
    r.advance_until_stack_empty();
    assert_eq!(r.state().objects[&other].zone, Zone::Graveyard);
    assert_eq!(r.state().objects[&mageta].zone, Zone::Battlefield);
}
