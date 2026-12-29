//! Heroic: "Whenever you cast a spell that targets this creature, put a +1/+1
//! counter on it." CR 608.2k: "it" is this creature, not the cast spell.

use engine::game::object_reads::Reader;
use engine::game::scenario::{GameScenario, P0};
use engine::types::counter::CounterType;
use engine::types::phase::Phase;

#[test]
fn fabled_hero_heroic_counter_lands_on_the_hero() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let hero = s
        .add_creature(P0, "Fabled Hero", 2, 2)
        .from_oracle_text(
            "Double strike\nHeroic — Whenever you cast a spell that targets this creature, put a +1/+1 counter on it.",
        )
        .id();
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Tap Spell", true, "Tap target creature.")
        .id();
    let mut r = s.build();
    r.cast(spell).target_object(hero).resolve();
    let counters = r.state().objects[&hero]
        .counters(Reader::Outside)
        .get(&CounterType::Plus1Plus1)
        .copied()
        .unwrap_or(0);
    assert_eq!(counters, 1, "the heroic counter goes on the hero");
    assert!(r.state().objects[&hero].tapped, "the spell resolved");
}
