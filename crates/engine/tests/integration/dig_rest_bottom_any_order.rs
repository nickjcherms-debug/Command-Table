//! Peer Through Depths: "Look at the top five cards of your library. You may
//! reveal an instant or sorcery card from among them and put it into your
//! hand. Put the rest on the bottom of your library in any order."
//!
//! CR 401.4 + CR 608.2d: after the keep, the controller announces the order of
//! the remaining cards put on the bottom "in any order", and they land in
//! exactly that order.

use engine::game::ability_utils::build_resolved_from_def;
use engine::game::effects::resolve_ability_chain;
use engine::game::engine::apply;
use engine::game::zones::create_object;
use engine::parser::oracle_effect::parse_effect_chain;
use engine::types::ability::AbilityKind;
use engine::types::actions::GameAction;
use engine::types::card_type::CoreType;
use engine::types::game_state::{GameState, WaitingFor};
use engine::types::identifiers::{CardId, ObjectId};
use engine::types::player::PlayerId;
use engine::types::zones::Zone;

const PEER: &str = "Look at the top five cards of your library. You may reveal an instant or sorcery card from among them and put it into your hand. Put the rest on the bottom of your library in any order.";

#[test]
fn peer_through_depths_orders_the_rest_on_the_bottom() {
    let def = parse_effect_chain(PEER, AbilityKind::Spell);
    let mut state = GameState::new_two_player(11);
    let lib: Vec<ObjectId> = (0..6)
        .map(|i| {
            let id = create_object(
                &mut state,
                CardId(100 + i),
                PlayerId(0),
                format!("Card {i}"),
                Zone::Library,
            );
            let obj = state.objects.get_mut(&id).unwrap();
            obj.card_types.core_types.push(CoreType::Instant);
            obj.base_card_types = obj.card_types.clone();
            id
        })
        .collect();
    let looked: Vec<ObjectId> = state.players[0].library.iter().take(5).copied().collect();
    let below = lib.iter().copied().find(|id| !looked.contains(id)).unwrap();
    let source = create_object(
        &mut state,
        CardId(1),
        PlayerId(0),
        "Peer Through Depths".to_string(),
        Zone::Stack,
    );
    let ability = build_resolved_from_def(&def, source, PlayerId(0));
    let mut events = Vec::new();
    resolve_ability_chain(&mut state, &ability, &mut events, 0).expect("resolves");
    assert!(
        matches!(state.waiting_for, WaitingFor::DigChoice { .. }),
        "{:?}",
        state.waiting_for
    );
    let keep = looked[0];
    apply(
        &mut state,
        PlayerId(0),
        GameAction::SelectCards { cards: vec![keep] },
    )
    .expect("keep");
    assert_eq!(state.objects[&keep].zone, Zone::Hand);

    let mut rest: Vec<ObjectId> = looked[1..].to_vec();
    match &state.waiting_for {
        WaitingFor::DigRestSplitChoice {
            cards, top_count, ..
        } => {
            assert_eq!(*top_count, 0, "nothing goes on top");
            assert_eq!(cards.len(), 4, "the four unkept cards are ordered");
        }
        other => panic!("the controller must order the rest (CR 401.4), got {other:?}"),
    }
    rest.reverse();
    apply(
        &mut state,
        PlayerId(0),
        GameAction::SelectCards {
            cards: rest.clone(),
        },
    )
    .expect("order");
    let library: Vec<ObjectId> = state.players[0].library.iter().copied().collect();
    assert_eq!(library[0], below, "the unlooked card is now on top");
    assert_eq!(
        &library[library.len() - 4..],
        rest.as_slice(),
        "bottom in the announced order"
    );
}
