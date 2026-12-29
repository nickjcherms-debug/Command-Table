//! "Enchanted creature gets +1/+1 for each [+1/+1 counter on] other creature
//! you control" — CR 611.3a: "other" excludes the enchanted creature itself.

use engine::game::effects::attach::attach_to;
use engine::game::layers::evaluate_layers;
use engine::game::object_reads::Reader;
use engine::game::scenario::{GameRunner, GameScenario, P0};
use engine::types::counter::CounterType;
use engine::types::identifiers::ObjectId;
use engine::types::phase::Phase;

fn board(name: &str, text: &str) -> (GameRunner, ObjectId) {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let host = s.add_creature(P0, "Host", 1, 1).id();
    let other = s.add_creature(P0, "Other", 1, 1).id();
    let aura = s
        .add_enchantment_from_oracle(P0, name, "")
        .with_subtypes(vec!["Aura"])
        .from_oracle_text(text)
        .id();
    let mut r = s.build();
    attach_to(r.state_mut(), aura, host);
    for id in [host, other] {
        r.state_mut()
            .objects
            .get_mut(&id)
            .unwrap()
            .counters_mut(Reader::Outside)
            .insert(CounterType::Plus1Plus1, 2);
    }
    r.state_mut().layers_dirty.mark_full();
    evaluate_layers(r.state_mut());
    (r, host)
}

#[test]
fn gleam_counts_counters_on_other_creatures_only() {
    let (r, host) = board(
        "Gleam of Authority",
        "Enchant creature\nEnchanted creature gets +1/+1 for each +1/+1 counter on other creatures you control.\nEnchanted creature has vigilance and \"{W}, {T}: Bolster 1.\"",
    );
    // 1/1 base + 2 own counters + 2 (the other creature's counters).
    assert_eq!(r.state().objects[&host].power(Reader::Outside), Some(5));
}

#[test]
fn bravado_counts_other_creatures_only() {
    let (r, host) = board(
        "Bravado",
        "Enchant creature\nEnchanted creature gets +1/+1 for each other creature you control.",
    );
    // 1/1 base + 2 own counters + 1 (one other creature).
    assert_eq!(r.state().objects[&host].power(Reader::Outside), Some(4));
}
