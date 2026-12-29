//! Murmurs from Beyond: "Reveal the top three cards of your library. An
//! opponent chooses one of them. Put that card into your graveyard and the rest
//! into your hand."
//!
//! CR 608.2c + CR 608.2d: the opponent picks one revealed card; that card goes
//! to the graveyard and the other two go to the caster's hand.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const MURMURS: &str = "Reveal the top three cards of your library. An opponent chooses one of them. Put that card into your graveyard and the rest into your hand.";

#[test]
fn opponent_choice_goes_to_graveyard_and_the_rest_to_hand() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Murmurs from Beyond", true, MURMURS)
        .id();
    let deep = s.add_card_to_library_top(P0, "Deep");
    let c = s.add_card_to_library_top(P0, "C");
    let b = s.add_card_to_library_top(P0, "B");
    let a = s.add_card_to_library_top(P0, "A");
    let mut r = s.build();
    let _ = r.cast(spell).resolve();
    let mut chosen = false;
    for _ in 0..20 {
        match r.state().waiting_for.clone() {
            WaitingFor::ChooseFromZoneChoice { cards, player, .. } => {
                assert_eq!(player, P1, "an opponent chooses");
                assert_eq!(cards.len(), 3);
                assert!(!cards.contains(&deep));
                r.act(GameAction::SelectCards { cards: vec![b] })
                    .expect("choose");
                chosen = true;
            }
            WaitingFor::Priority { .. } => {
                if r.state().stack.is_empty() {
                    break;
                }
                r.act(GameAction::PassPriority).expect("pass");
            }
            other => panic!("unexpected prompt: {other:?}"),
        }
    }
    assert!(chosen);
    let st = r.state();
    assert_eq!(st.objects[&b].zone, Zone::Graveyard, "the chosen card");
    assert_eq!(st.objects[&a].zone, Zone::Hand);
    assert_eq!(st.objects[&c].zone, Zone::Hand);
    assert_eq!(st.objects[&deep].zone, Zone::Library);
}
