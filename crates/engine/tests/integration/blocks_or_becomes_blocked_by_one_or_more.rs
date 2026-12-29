//! "Whenever this creature blocks or becomes blocked by one or more <blockers>"
//! (Amphibious Kavu, Dwarven Soldier, Serra Inquisitors). CR 509.1h + CR 603.2c.
//!
//! Before the fix the blocker filter was dropped, so the trigger fired for any
//! block.

use engine::game::combat::AttackTarget;
use engine::game::object_reads::Reader;
use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::identifiers::ObjectId;
use engine::types::mana::ManaColor;
use engine::types::phase::Phase;

const AMPHIBIOUS_KAVU: &str = "Whenever this creature blocks or becomes blocked by one or more blue and/or black creatures, this creature gets +3/+3 until end of turn.";

fn pass_until(r: &mut GameRunner, done: impl Fn(&GameRunner) -> bool) {
    for _ in 0..60 {
        if done(r) {
            return;
        }
        r.act(GameAction::PassPriority).expect("pass priority");
    }
    panic!("never reached: {:?}", r.state().waiting_for);
}

fn kavu_power_after_blocks(blocker_color: ManaColor) -> i32 {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let kavu = s
        .add_creature_from_oracle(P0, "Amphibious Kavu", 2, 2, AMPHIBIOUS_KAVU)
        .id();
    let blockers: Vec<ObjectId> = (0..2)
        .map(|i| {
            s.add_creature(P1, &format!("Blocker {i}"), 0, 4)
                .with_color(vec![blocker_color])
                .id()
        })
        .collect();
    let mut r = s.build();
    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareAttackers { .. })
    });
    r.declare_attackers(&[(kavu, AttackTarget::Player(P1))])
        .expect("attack");
    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareBlockers { .. })
    });
    r.declare_blockers(&[(blockers[0], kavu), (blockers[1], kavu)])
        .expect("double block");
    r.advance_until_stack_empty();
    r.state().objects[&kavu].power(Reader::Outside).unwrap()
}

#[test]
fn pumps_once_when_blocked_by_black_creatures() {
    assert_eq!(
        kavu_power_after_blocks(ManaColor::Black),
        5,
        "one +3/+3 for one or more qualifying blockers"
    );
}

#[test]
fn does_not_pump_when_blocked_by_green_creatures() {
    assert_eq!(kavu_power_after_blocks(ManaColor::Green), 2);
}
