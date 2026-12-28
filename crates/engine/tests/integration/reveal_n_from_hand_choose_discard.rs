//! "Target player reveals three cards from their hand. You choose two of them.
//! That player discards those cards." (Noggin Whack; Mire's Toll, Disciple of
//! Phenax, Thieving Sprite and the rest of the class reveal, choose, discard.)
//! CR 701.20a + CR 701.9a: the chosen cards come from the revealed hand cards and
//! the target player discards exactly those.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const NOGGIN: &str = "Target player reveals three cards from their hand. You choose two of them. That player discards those cards.";

#[test]
fn noggin_whack_discards_the_two_chosen_revealed_cards() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Noggin Whack", false, NOGGIN)
        .id();
    let a = s.add_creature_to_hand(P1, "A", 1, 1).id();
    let b = s.add_creature_to_hand(P1, "B", 1, 1).id();
    let c = s.add_creature_to_hand(P1, "C", 1, 1).id();
    let mut r = s.build();
    let _ = r.cast(spell).target_player(P1).resolve();
    let mut chosen = false;
    for _ in 0..20 {
        match r.state().waiting_for.clone() {
            WaitingFor::Priority { .. } => {
                if r.state().stack.is_empty() {
                    break;
                }
                r.act(GameAction::PassPriority).expect("pass");
            }
            WaitingFor::ChooseFromZoneChoice { cards, player, .. } => {
                assert_eq!(player, P0, "you choose");
                assert!(cards.contains(&a) && cards.contains(&b));
                r.act(GameAction::SelectCards { cards: vec![a, b] })
                    .expect("choose two");
                chosen = true;
            }
            other => {
                // The revealing player picks which three to reveal (all of them).
                let _ = other;
                r.act(GameAction::SelectCards {
                    cards: vec![a, b, c],
                })
                .expect("reveal");
            }
        }
    }
    assert!(chosen, "the controller chose from the revealed cards");
    assert_eq!(r.state().objects[&a].zone, Zone::Graveyard);
    assert_eq!(r.state().objects[&b].zone, Zone::Graveyard);
    assert_eq!(r.state().objects[&c].zone, Zone::Hand);
}
