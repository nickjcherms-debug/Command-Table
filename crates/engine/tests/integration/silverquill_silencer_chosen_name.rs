//! "Whenever an opponent casts a spell with the chosen name, they lose 3 life
//! and you draw a card." (Silverquill Silencer; Curse of Silence's trigger reads
//! the same qualifier.) CR 201.2 + CR 607.2d.
//!
//! Before the fix every spell an opponent cast triggered it.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::ability::ChosenAttribute;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;

const SILENCER: &str = "Whenever an opponent casts a spell with the chosen name, they lose 3 life and you draw a card.";

fn p1_life_after_casting(name: &str) -> i32 {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    s.with_library_top(P0, &["Top One", "Top Two"]);
    let silencer = s
        .add_creature(P0, "Silverquill Silencer", 3, 2)
        .from_oracle_text(SILENCER)
        .id();
    let spell = s
        .add_spell_to_hand_from_oracle(P1, name, true, "You gain 1 life.")
        .id();
    let mut r = s.build();
    r.state_mut()
        .objects
        .get_mut(&silencer)
        .unwrap()
        .chosen_attributes
        .push(ChosenAttribute::CardName("Shock".to_string()));
    r.state_mut().priority_player = P1;
    r.state_mut().waiting_for = WaitingFor::Priority { player: P1 };
    let _ = r.cast(spell).resolve();
    r.advance_until_stack_empty();
    r.state().players.iter().find(|p| p.id == P1).unwrap().life
}

#[test]
fn silencer_punishes_the_chosen_name() {
    assert_eq!(p1_life_after_casting("Shock"), 20 - 3 + 1);
}

#[test]
fn silencer_ignores_another_name() {
    assert_eq!(p1_life_after_casting("Opt"), 20 + 1);
}
