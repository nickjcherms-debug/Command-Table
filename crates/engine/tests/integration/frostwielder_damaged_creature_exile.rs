//! Frostwielder: "If a creature dealt damage by this creature this turn would
//! die, exile it instead. {T}: This creature deals 1 damage to any target."
//!
//! CR 614.1a + CR 700.4: the replacement moves the dying creature that THIS
//! creature damaged this turn to exile — not Frostwielder itself, and not a
//! creature it never damaged.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const FROSTWIELDER: &str = "If a creature dealt damage by this creature this turn would die, exile it instead.\n{T}: This creature deals 1 damage to any target.";

#[test]
fn creature_it_damaged_is_exiled_instead_of_dying() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let wielder = s
        .add_creature(P0, "Frostwielder", 1, 2)
        .from_oracle_text(FROSTWIELDER)
        .id();
    let victim = s.add_creature(P1, "Victim", 1, 1).id();
    let mut r = s.build();
    let _ = r.activate(wielder, 0).target_object(victim).resolve();
    for _ in 0..10 {
        match r.state().waiting_for.clone() {
            WaitingFor::Priority { .. } if r.state().stack.is_empty() => break,
            WaitingFor::Priority { .. } => {
                r.act(GameAction::PassPriority).expect("pass");
            }
            WaitingFor::ReplacementChoice { .. } => {
                r.act(GameAction::ChooseReplacement { index: 0 })
                    .expect("replacement");
            }
            other => panic!("unexpected prompt {other:?}"),
        }
    }
    assert_eq!(
        r.state().objects[&victim].zone,
        Zone::Exile,
        "the damaged creature is exiled"
    );
    assert_eq!(
        r.state().objects[&wielder].zone,
        Zone::Battlefield,
        "Frostwielder itself is untouched"
    );
}
