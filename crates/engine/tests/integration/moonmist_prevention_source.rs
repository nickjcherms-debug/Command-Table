//! "Prevent all combat damage that would be dealt this turn by creatures other
//! than Werewolves and Wolves." (Moonmist.) CR 615.1a + CR 608.2c.
//!
//! Before the fix every creature's combat damage was prevented.

use engine::game::combat::AttackTarget;
use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;

#[test]
fn moonmist_lets_wolves_through() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(
            P0,
            "Moonmist",
            true,
            "Prevent all combat damage that would be dealt this turn by creatures other than Werewolves and Wolves.",
        )
        .id();
    let wolf = s
        .add_creature(P0, "Wolf", 3, 3)
        .with_subtypes(vec!["Wolf"])
        .id();
    let bear = s.add_creature(P0, "Bear", 2, 2).id();
    let mut r = s.build();
    let _ = r.cast(spell).resolve();
    r.advance_until_stack_empty();
    let life_before = r.state().players.iter().find(|p| p.id == P1).unwrap().life;
    r.advance_to_combat();
    r.declare_attackers(&[
        (wolf, AttackTarget::Player(P1)),
        (bear, AttackTarget::Player(P1)),
    ])
    .expect("attack");
    for _ in 0..16 {
        if matches!(r.state().phase, Phase::EndCombat | Phase::PostCombatMain) {
            break;
        }
        match r.state().waiting_for.clone() {
            WaitingFor::Priority { .. } => {
                r.act(GameAction::PassPriority).expect("pass");
            }
            WaitingFor::DeclareBlockers { .. } => {
                r.act(GameAction::DeclareBlockers {
                    assignments: vec![],
                })
                .expect("no blocks");
            }
            other => panic!("unexpected prompt {other:?}"),
        }
    }
    let life_after = r.state().players.iter().find(|p| p.id == P1).unwrap().life;
    assert_eq!(
        life_before - life_after,
        3,
        "only the Wolf's combat damage is dealt"
    );
}
