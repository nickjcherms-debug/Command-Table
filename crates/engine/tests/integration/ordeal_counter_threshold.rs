//! Ordeal of Heliod: "Whenever enchanted creature attacks, put a +1/+1 counter
//! on it. Then if it has three or more +1/+1 counters on it, sacrifice this
//! Aura. When you sacrifice this Aura, you gain 10 life."
//!
//! CR 608.2k + CR 122.1: "it" is the attacking creature — the threshold reads
//! that creature's counters, so its third counter sacrifices the Aura.
//! CR 201.5 + CR 701.21a: "sacrifice this Aura" sacrifices the Aura only,
//! never the enchanted creature the earlier instruction put a counter on.

use engine::game::combat::AttackTarget;
use engine::game::effects::attach::attach_to;
use engine::game::layers::evaluate_layers;
use engine::game::object_reads::Reader;
use engine::game::scenario::{GameScenario, P0, P1};
use engine::game::trigger_index::reindex_object_triggers;
use engine::types::actions::GameAction;
use engine::types::counter::CounterType;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const ORDEAL: &str = "Enchant creature\nWhenever enchanted creature attacks, put a +1/+1 counter on it. Then if it has three or more +1/+1 counters on it, sacrifice this Aura.\nWhen you sacrifice this Aura, you gain 10 life.";

fn attack_with(counters: u32) -> (Zone, i32, u32) {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let bear = s.add_creature(P0, "Bear", 2, 2).id();
    let aura = s
        .add_enchantment_from_oracle(P0, "Ordeal of Heliod", "")
        .with_subtypes(vec!["Aura"])
        .from_oracle_text(ORDEAL)
        .id();
    let mut r = s.build();
    // CR 303.4: attach the Aura to the creature.
    attach_to(r.state_mut(), aura, bear);
    assert_eq!(r.state().objects[&aura].attached_to, Some(bear.into()));
    evaluate_layers(r.state_mut());
    reindex_object_triggers(r.state_mut(), aura);
    if counters > 0 {
        r.state_mut()
            .objects
            .get_mut(&bear)
            .unwrap()
            .counters_mut(Reader::Outside)
            .insert(CounterType::Plus1Plus1, counters);
    }
    let life = r.state().players[0].life;
    r.advance_to_phase(Phase::DeclareAttackers);
    r.act(GameAction::DeclareAttackers {
        attacks: vec![(bear, AttackTarget::Player(P1))],
        bands: vec![],
    })
    .expect("attack declared");
    assert_eq!(r.state().objects[&aura].attached_to, Some(bear.into()));
    r.advance_until_stack_empty();
    assert!(
        matches!(r.state().waiting_for, WaitingFor::Priority { .. }),
        "{:?}",
        r.state().waiting_for
    );
    let on_bear = r.state().objects[&bear]
        .counters(Reader::Outside)
        .get(&CounterType::Plus1Plus1)
        .copied()
        .unwrap_or(0);
    (
        r.state().objects[&aura].zone,
        r.state().players[0].life - life,
        on_bear,
    )
}

#[test]
fn third_counter_on_the_attacker_sacrifices_the_ordeal() {
    let (zone, gained, counters) = attack_with(2);
    assert_eq!(counters, 3, "the creature stays on the battlefield");
    assert_eq!(zone, Zone::Graveyard, "three counters on the creature");
    assert_eq!(gained, 10, "the sacrifice trigger fires");
}

#[test]
fn fewer_than_three_counters_keeps_the_ordeal() {
    let (zone, gained, counters) = attack_with(0);
    assert_eq!(counters, 1);
    assert_eq!(zone, Zone::Battlefield);
    assert_eq!(gained, 0);
}
