//! "Destroy each creature that isn't all colors." (Iridian Maelstrom; Invasion
//! of Ravnica's "that isn't exactly two colors" uses the same negated count.)
//! CR 105.2.
//!
//! Before the fix every creature was destroyed.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::mana::ManaColor;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

#[test]
fn iridian_maelstrom_spares_a_five_color_creature() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(
            P0,
            "Iridian Maelstrom",
            false,
            "Destroy each creature that isn't all colors.",
        )
        .id();
    let mono = s
        .add_creature(P1, "Mono", 2, 2)
        .with_color(vec![ManaColor::Red])
        .id();
    let rainbow = s
        .add_creature(P1, "Rainbow", 2, 2)
        .with_color(vec![
            ManaColor::White,
            ManaColor::Blue,
            ManaColor::Black,
            ManaColor::Red,
            ManaColor::Green,
        ])
        .id();
    let mut r = s.build();
    let _ = r.cast(spell).resolve();
    r.advance_until_stack_empty();
    assert_eq!(r.state().objects[&mono].zone, Zone::Graveyard);
    assert_eq!(r.state().objects[&rainbow].zone, Zone::Battlefield);
}
