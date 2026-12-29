//! Codecracker Hound / Faerie Snoop: "look at the top two cards of your
//! library. Put one into your hand and the other into your graveyard."
//!
//! CR 401.4 + CR 701.20e + CR 608.2c: exactly one looked-at card goes to hand
//! and the other goes to the graveyard; neither card enters the graveyard
//! before the choice is made.

use engine::game::ability_utils::build_resolved_from_def;
use engine::game::effects::resolve_ability_chain;
use engine::game::zones::create_object;
use engine::parser::oracle_effect::parse_effect_chain;
use engine::types::ability::AbilityKind;
use engine::types::actions::GameAction;
use engine::types::game_state::{GameState, WaitingFor};
use engine::types::identifiers::{CardId, ObjectId};
use engine::types::player::PlayerId;
use engine::types::zones::Zone;

const BODY: &str =
    "Look at the top two cards of your library. Put one into your hand and the other into your graveyard.";

#[test]
fn one_to_hand_and_the_other_to_graveyard() {
    let def = parse_effect_chain(BODY, AbilityKind::Spell);
    let mut state = GameState::new_two_player(7);
    let lib: Vec<ObjectId> = (0..3)
        .map(|i| {
            create_object(
                &mut state,
                CardId(100 + i),
                PlayerId(0),
                format!("Card {i}"),
                Zone::Library,
            )
        })
        .collect();
    let top: Vec<ObjectId> = state.players[0].library.iter().take(2).copied().collect();
    let source = create_object(
        &mut state,
        CardId(1),
        PlayerId(0),
        "Codecracker Hound".to_string(),
        Zone::Battlefield,
    );
    let ability = build_resolved_from_def(&def, source, PlayerId(0));
    let mut events = Vec::new();
    resolve_ability_chain(&mut state, &ability, &mut events, 0).expect("resolves");

    let WaitingFor::DigChoice { cards, .. } = state.waiting_for.clone() else {
        panic!("expected DigChoice, got {:?}", state.waiting_for);
    };
    assert_eq!(cards.len(), 2, "only the top two are looked at");
    for id in &top {
        assert_eq!(
            state.objects[id].zone,
            Zone::Library,
            "no card moved before the choice"
        );
    }
    let keep = cards[0];
    let other = cards[1];
    engine::game::engine::apply(
        &mut state,
        PlayerId(0),
        GameAction::SelectCards { cards: vec![keep] },
    )
    .expect("select");
    assert_eq!(state.objects[&keep].zone, Zone::Hand);
    assert_eq!(state.objects[&other].zone, Zone::Graveyard);
    let untouched: Vec<_> = lib.iter().filter(|id| !top.contains(id)).collect();
    assert_eq!(state.objects[untouched[0]].zone, Zone::Library);
}
