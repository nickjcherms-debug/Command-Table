//! "Choose a creature type other than Wall." (Standardize; Imagecrafter,
//! Mistform Mutant and Unnatural Selection print the same choice.) CR 205.3m.
//!
//! Before the fix Wall was offered and accepted.

use engine::game::scenario::{GameScenario, P0};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;

#[test]
fn standardize_does_not_offer_wall() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(
            P0,
            "Standardize",
            true,
            "Choose a creature type other than Wall. Each creature becomes that type until end of turn.",
        )
        .id();
    let mut r = s.build();
    let _ = r.cast(spell).resolve();
    for _ in 0..10 {
        if matches!(r.state().waiting_for, WaitingFor::NamedChoice { .. }) {
            break;
        }
        r.act(GameAction::PassPriority).expect("pass");
    }
    let WaitingFor::NamedChoice { options, .. } = r.state().waiting_for.clone() else {
        panic!(
            "expected a creature-type choice: {:?}",
            r.state().waiting_for
        );
    };
    assert!(
        options.iter().any(|o| o == "Elf"),
        "other types are offered"
    );
    assert!(!options.iter().any(|o| o == "Wall"), "Wall is not offered");
    assert!(
        r.act(GameAction::ChooseOption {
            choice: "Wall".to_string(),
        })
        .is_err(),
        "Wall is not a legal answer"
    );
}
