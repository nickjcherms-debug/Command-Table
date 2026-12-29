//! "Choose a nonland card name." (Memoricide; Meddling Mage, Nevermore,
//! Cranial Extraction and the rest of the class print the same choice.)
//! CR 201.4a: the named card must have the printed characteristic, so a land
//! name is not a legal answer.
//!
//! Before the fix the choice accepted any card name.

use std::collections::HashMap;
use std::sync::Arc;

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::card::CardFace;
use engine::types::card_type::{CardType, CoreType};
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;

const MEMORICIDE: &str = "Choose a nonland card name. Search target player's graveyard, hand, and library for any number of cards with that name and exile them. Then that player shuffles.";

fn face(name: &str, core: CoreType) -> CardFace {
    CardFace {
        name: name.to_string(),
        card_type: CardType {
            core_types: vec![core],
            ..CardType::default()
        },
        ..CardFace::default()
    }
}

#[test]
fn nonland_card_name_choice_rejects_a_land_name() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Memoricide", false, MEMORICIDE)
        .id();
    let _ = s.add_creature(P1, "Grizzly Bears", 2, 2).id();
    let mut r = s.build();
    {
        let state = r.state_mut();
        state.all_card_names = vec!["Forest".to_string(), "Grizzly Bears".to_string()].into();
        let registry: HashMap<String, CardFace> = [
            ("forest".to_string(), face("Forest", CoreType::Land)),
            (
                "grizzly bears".to_string(),
                face("Grizzly Bears", CoreType::Creature),
            ),
        ]
        .into_iter()
        .collect();
        state.card_face_registry = Arc::new(registry);
    }

    let _ = r.cast(spell).target_player(P1).resolve();
    for _ in 0..10 {
        if matches!(r.state().waiting_for, WaitingFor::NamedChoice { .. }) {
            break;
        }
        r.act(GameAction::PassPriority).expect("pass");
    }
    assert!(
        matches!(r.state().waiting_for, WaitingFor::NamedChoice { .. }),
        "the spell asks for a card name: {:?}",
        r.state().waiting_for
    );
    assert!(
        r.act(GameAction::ChooseOption {
            choice: "Forest".to_string(),
        })
        .is_err(),
        "CR 201.4a: a land's name is not a nonland card name"
    );
    r.act(GameAction::ChooseOption {
        choice: "Grizzly Bears".to_string(),
    })
    .expect("a creature's name is a nonland card name");
}
