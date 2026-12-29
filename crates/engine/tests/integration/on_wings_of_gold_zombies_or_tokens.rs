//! "Creatures you control that are Zombies and/or tokens get +1/+1 and have
//! flying." (On Wings of Gold.) CR 111.1 + CR 205.3.
//!
//! Before the fix every creature you control got the bonus.

use engine::game::object_reads::Reader;
use engine::game::scenario::{GameScenario, P0};
use engine::types::phase::Phase;

#[test]
fn on_wings_of_gold_pumps_only_zombies_and_tokens() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    s.add_enchantment_from_oracle(
        P0,
        "On Wings of Gold",
        "Creatures you control that are Zombies and/or tokens get +1/+1 and have flying.",
    );
    let zombie = s
        .add_creature(P0, "Zombie", 2, 2)
        .with_subtypes(vec!["Zombie"])
        .id();
    let token = s.add_creature(P0, "Soldier Token", 1, 1).id();
    let plain = s.add_creature(P0, "Bear", 2, 2).id();
    let mut r = s.build();
    r.state_mut().objects.get_mut(&token).unwrap().is_token = true;
    engine::game::layers::evaluate_layers(r.state_mut());
    let power = |id| r.state().objects[&id].power(Reader::Outside);
    assert_eq!(power(zombie), Some(3));
    assert_eq!(power(token), Some(2));
    assert_eq!(power(plain), Some(2));
}
