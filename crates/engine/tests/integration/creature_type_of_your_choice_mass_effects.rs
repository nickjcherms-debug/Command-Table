//! "Destroy all creatures of the creature type of your choice." (Extinction;
//! Riptide Chronologist, Witch's Vengeance and Defensive Maneuvers share the
//! printed choice.) CR 205.3m + CR 608.2d.
//!
//! Before the fix the choice was dropped and the effect hit every creature.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const EXTINCTION: &str = "Destroy all creatures of the creature type of your choice.";

#[test]
fn extinction_destroys_only_the_chosen_creature_type() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Extinction", false, EXTINCTION)
        .id();
    let elf = s
        .add_creature(P1, "Llanowar Elves", 1, 1)
        .with_subtypes(vec!["Elf", "Druid"])
        .id();
    let goblin = s
        .add_creature(P1, "Goblin Piker", 2, 1)
        .with_subtypes(vec!["Goblin", "Warrior"])
        .id();
    let mut r = s.build();

    let _ = r.cast(spell).resolve();
    for _ in 0..10 {
        if matches!(r.state().waiting_for, WaitingFor::NamedChoice { .. }) {
            break;
        }
        r.act(GameAction::PassPriority).expect("pass");
    }
    assert!(
        matches!(r.state().waiting_for, WaitingFor::NamedChoice { .. }),
        "the spell asks for a creature type: {:?}",
        r.state().waiting_for
    );
    r.act(GameAction::ChooseOption {
        choice: "Elf".to_string(),
    })
    .expect("choose Elf");
    r.advance_until_stack_empty();

    assert_eq!(
        r.state().objects[&elf].zone,
        Zone::Graveyard,
        "the Elf is destroyed"
    );
    assert_eq!(
        r.state().objects[&goblin].zone,
        Zone::Battlefield,
        "a creature of another type survives"
    );
}
