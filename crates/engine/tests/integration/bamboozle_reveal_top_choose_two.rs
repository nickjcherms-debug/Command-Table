//! Bamboozle: "Target player reveals the top four cards of their library. You
//! choose two of those cards and put them into that player's graveyard. Put
//! the rest on top of their library in any order."
//!
//! CR 701.20a + CR 608.2c + CR 401.4: the two chosen revealed cards go to that
//! player's graveyard; the other two stay on top of that library.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const BAMBOOZLE: &str = "Target player reveals the top four cards of their library. You choose two of those cards and put them into that player's graveyard. Put the rest on top of their library in any order.";

#[test]
fn bamboozle_mills_the_two_chosen_and_keeps_the_rest_on_top() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Bamboozle", false, BAMBOOZLE)
        .id();
    // A fifth card below the four revealed ones (later additions go on top).
    let deep = s.add_card_to_library_top(P1, "Deep");
    let d = s.add_card_to_library_top(P1, "D");
    let c = s.add_card_to_library_top(P1, "C");
    let b = s.add_card_to_library_top(P1, "B");
    let a = s.add_card_to_library_top(P1, "A");
    let mut r = s.build();
    let _ = r.cast(spell).target_player(P1).resolve();
    let mut chosen = false;
    for _ in 0..20 {
        match r.state().waiting_for.clone() {
            WaitingFor::ChooseFromZoneChoice { cards, player, .. } if !chosen => {
                assert_eq!(player, P0);
                assert_eq!(cards.len(), 4, "the four revealed cards are offered");
                assert!(!cards.contains(&deep));
                r.act(GameAction::SelectCards { cards: vec![a, c] })
                    .expect("choose");
                chosen = true;
            }
            WaitingFor::Priority { .. } => {
                if r.state().stack.is_empty() {
                    break;
                }
                r.act(GameAction::PassPriority).expect("pass");
            }
            other => {
                // Ordering the rest on top: accept the offered order.
                let cards = match &other {
                    WaitingFor::ChooseFromZoneChoice { cards, .. } => cards.clone(),
                    // CR 401.4: the controller orders the rest on top, one pick at a time.
                    WaitingFor::EffectZoneChoice { cards, count, .. } => {
                        cards.iter().take(*count).copied().collect()
                    }
                    _ => vec![b, d],
                };
                r.act(GameAction::SelectCards { cards })
                    .unwrap_or_else(|e| panic!("unexpected wait {other:?}: {e:?}"));
            }
        }
    }
    assert!(chosen);
    let st = r.state();
    assert_eq!(st.objects[&a].zone, Zone::Graveyard);
    assert_eq!(st.objects[&c].zone, Zone::Graveyard);
    assert_eq!(st.objects[&a].owner, P1);
    let top: Vec<_> = st.players[1].library.iter().take(2).copied().collect();
    assert!(
        top.contains(&b) && top.contains(&d),
        "the rest stay on top: {top:?}"
    );
    assert_eq!(st.objects[&deep].zone, Zone::Library);
}
