//! "Whenever you cast a spell that's both white and black, this creature has
//! base power and toughness 4/4 until end of turn and gains flying until end of
//! turn." (Nightsky Mimic; Riverfall and Shorecrasher Mimic print the same
//! colour pair.) CR 105.2 + CR 603.2.
//!
//! Before the fix any spell triggered it.

use engine::game::object_reads::Reader;
use engine::game::scenario::{GameScenario, P0};
use engine::types::mana::ManaColor;
use engine::types::phase::Phase;

const MIMIC: &str = "Whenever you cast a spell that's both white and black, this creature has base power and toughness 4/4 until end of turn and gains flying until end of turn.";
const SPELL: &str = "You gain 1 life.";

fn mimic_power_after_casting(colors: Vec<ManaColor>) -> i32 {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let mimic = s
        .add_creature(P0, "Nightsky Mimic", 2, 1)
        .from_oracle_text(MIMIC)
        .id();
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Test Spell", true, SPELL)
        .with_color(colors)
        .id();
    let mut r = s.build();
    let _ = r.cast(spell).resolve();
    r.advance_until_stack_empty();
    r.state().objects[&mimic]
        .power(Reader::Outside)
        .unwrap_or_default()
}

#[test]
fn nightsky_mimic_grows_for_a_white_and_black_spell() {
    assert_eq!(
        mimic_power_after_casting(vec![ManaColor::White, ManaColor::Black]),
        4
    );
}

#[test]
fn nightsky_mimic_ignores_a_mono_white_spell() {
    assert_eq!(mimic_power_after_casting(vec![ManaColor::White]), 2);
}
