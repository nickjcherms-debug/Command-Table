//! "<Subtype> creatures you control" names only permanents of that subtype that
//! are creatures right now (CR 205.2b + CR 301.7).
//!
//! A Vehicle is an artifact; it is a creature only while crewed (CR 702.122a).
//! Before the fix, "Vehicle creatures you control" lost its creature noun and
//! matched every Vehicle, crewed or not.
//!
//! - Anthem: "Vehicle creatures you control get +1/+1." (the Captain Kirk,
//!   Boldly Going shape: "Spacecraft creatures you control get +3/+3.")
//! - Lifecraft Engine: "Vehicle creatures you control are the chosen creature
//!   type in addition to their other types."

use engine::game::object_reads::Reader;
use engine::game::scenario::{GameRunner, GameScenario, P0};
use engine::types::ability::ChosenAttribute;
use engine::types::actions::GameAction;
use engine::types::card_type::CoreType;
use engine::types::identifiers::ObjectId;
use engine::types::phase::Phase;

const VEHICLE_ANTHEM: &str = "Vehicle creatures you control get +1/+1.";
const LIFECRAFT_ENGINE: &str = "As this Vehicle enters, choose a creature type.\n\
Vehicle creatures you control are the chosen creature type in addition to their other types.\n\
Crew 3";
const PLAIN_VEHICLE: &str = "Crew 1";

fn add_vehicle(s: &mut GameScenario, name: &str, oracle: &str, power: i32) -> ObjectId {
    s.add_creature(P0, name, power, power)
        .as_artifact()
        .with_subtypes(vec!["Vehicle"])
        .from_oracle_text(oracle)
        .id()
}

/// CR 702.122a: tap `crewers` to pay the crew cost and let the ability resolve.
fn crew(r: &mut GameRunner, vehicle: ObjectId, crewers: &[ObjectId]) {
    r.act(GameAction::CrewVehicle {
        vehicle_id: vehicle,
        creature_ids: vec![],
    })
    .expect("enter crew selection");
    r.act(GameAction::CrewVehicle {
        vehicle_id: vehicle,
        creature_ids: crewers.to_vec(),
    })
    .expect("pay the crew cost");
    r.advance_until_stack_empty();
}

fn is_creature(r: &GameRunner, id: ObjectId) -> bool {
    r.state().objects[&id]
        .card_types
        .core_types
        .contains(&CoreType::Creature)
}

#[test]
fn vehicle_creatures_anthem_skips_an_uncrewed_vehicle() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    s.add_creature_from_oracle(P0, "Commodore", 2, 2, VEHICLE_ANTHEM);
    let crewer = s.add_creature(P0, "Deckhand", 1, 1).id();
    let parked = add_vehicle(&mut s, "Parked Cart", PLAIN_VEHICLE, 3);
    let crewed = add_vehicle(&mut s, "Racing Cart", PLAIN_VEHICLE, 3);
    let mut r = s.build();

    crew(&mut r, crewed, &[crewer]);
    assert!(
        is_creature(&r, crewed),
        "reach: the crewed Vehicle is a creature"
    );
    assert!(!is_creature(&r, parked), "reach: the parked Vehicle is not");

    assert_eq!(
        r.state().objects[&crewed].power(Reader::Outside),
        Some(4),
        "crewed Vehicle gets +1/+1"
    );
    assert_eq!(
        r.state().objects[&parked].power(Reader::Outside),
        Some(3),
        "an uncrewed Vehicle is not a Vehicle creature"
    );
}

#[test]
fn lifecraft_engine_types_only_a_crewed_vehicle() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let engine_id = add_vehicle(&mut s, "Lifecraft Engine", LIFECRAFT_ENGINE, 3);
    let crewer = s.add_creature(P0, "Deckhand", 1, 1).id();
    let parked = add_vehicle(&mut s, "Parked Cart", PLAIN_VEHICLE, 3);
    let crewed = add_vehicle(&mut s, "Racing Cart", PLAIN_VEHICLE, 3);
    let mut r = s.build();
    r.state_mut()
        .objects
        .get_mut(&engine_id)
        .unwrap()
        .chosen_attributes
        .push(ChosenAttribute::CreatureType("Elf".to_string()));
    engine::game::layers::mark_layers_full(r.state_mut());
    engine::game::layers::flush_layers(r.state_mut());

    crew(&mut r, crewed, &[crewer]);
    assert!(
        is_creature(&r, crewed),
        "reach: the crewed Vehicle is a creature"
    );

    let has_elf = |r: &GameRunner, id: ObjectId| {
        r.state().objects[&id]
            .card_types
            .subtypes
            .iter()
            .any(|t| t == "Elf")
    };
    assert!(has_elf(&r, crewed), "a crewed Vehicle is the chosen type");
    assert!(
        !has_elf(&r, parked),
        "an uncrewed Vehicle is not a Vehicle creature (CR 205.3d)"
    );
}

/// Brenard, Ginger Sculptor: "Each creature you control that's a Food or a
/// Golem gets +2/+2 and has trample." A Food that isn't a creature is outside
/// the subject; a Food artifact creature is inside it.
#[test]
fn brenard_pumps_food_creatures_but_not_a_plain_food() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    s.add_creature_from_oracle(
        P0,
        "Brenard, Ginger Sculptor",
        2,
        4,
        "Each creature you control that's a Food or a Golem gets +2/+2 and has trample.",
    );
    let plain_food = s
        .add_creature(P0, "Gingerbread Loaf", 1, 1)
        .as_artifact()
        .with_subtypes(vec!["Food"])
        .id();
    let food_creature = s
        .add_creature(P0, "Gingerbread Cabin Kid", 1, 1)
        .as_artifact_creature()
        .with_subtypes(vec!["Food"])
        .id();
    let golem = s
        .add_creature(P0, "Clay Golem", 1, 1)
        .with_subtypes(vec!["Golem"])
        .id();
    let mut r = s.build();
    engine::game::layers::mark_layers_full(r.state_mut());
    engine::game::layers::flush_layers(r.state_mut());
    assert!(
        !is_creature(&r, plain_food),
        "reach: the plain Food is not a creature"
    );

    let power = |id: ObjectId| r.state().objects[&id].power(Reader::Outside);
    assert_eq!(power(food_creature), Some(3), "a Food creature gets +2/+2");
    assert_eq!(power(golem), Some(3), "a Golem creature gets +2/+2");
    assert_eq!(
        power(plain_food),
        Some(1),
        "a noncreature Food is not pumped"
    );
}
