//! Labyrinth Raptor: "Whenever a creature you control with menace becomes
//! blocked, defending player sacrifices a creature of their choice that's
//! blocking it." (CR 509.1g + CR 608.2k: "it" is the blocked attacker.)
//!
//! Before the fix "that's blocking it" was dropped, so the defending player
//! could sacrifice any creature, such as one that never blocked.

use engine::game::combat::AttackTarget;
use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::identifiers::ObjectId;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const LABYRINTH_RAPTOR: &str = "Menace\n\
Whenever a creature you control with menace becomes blocked, defending player sacrifices a creature of their choice that's blocking it.\n\
{B}{R}: Creatures you control with menace get +1/+0 until end of turn.";

fn pass_until(r: &mut GameRunner, done: impl Fn(&GameRunner) -> bool) {
    for _ in 0..50 {
        if done(r) {
            return;
        }
        r.act(GameAction::PassPriority).expect("pass priority");
    }
    panic!("never reached: {:?}", r.state().waiting_for);
}

fn on_battlefield(r: &GameRunner, id: ObjectId) -> bool {
    r.state().objects.get(&id).map(|o| o.zone) == Some(Zone::Battlefield)
}

#[test]
fn defending_player_sacrifices_only_a_blocker_of_the_menace_attacker() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    // The Raptor stays home: the attacker is a different creature with menace,
    // so "it" can only mean the blocked attacker, not the Raptor.
    s.add_creature_from_oracle(P0, "Labyrinth Raptor", 3, 3, LABYRINTH_RAPTOR);
    let attacker = s
        .add_creature_from_oracle(P0, "Prowler", 2, 2, "Menace")
        .id();
    let blocker_a = s.add_vanilla(P1, 0, 5);
    let blocker_b = s.add_vanilla(P1, 0, 5);
    // A creature that does not block is never "blocking it".
    let bystander = s.add_vanilla(P1, 0, 5);
    let mut r = s.build();

    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareAttackers { .. })
    });
    r.declare_attackers(&[(attacker, AttackTarget::Player(P1))])
        .expect("attack");
    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareBlockers { .. })
    });
    r.declare_blockers(&[(blocker_a, attacker), (blocker_b, attacker)])
        .expect("block with two");
    // The trigger resolves and the defending player chooses among the blockers.
    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::EffectZoneChoice { .. })
    });
    let WaitingFor::EffectZoneChoice { player, cards, .. } = r.state().waiting_for.clone() else {
        unreachable!()
    };
    assert_eq!(player, P1, "the defending player sacrifices");
    let mut offered = cards.clone();
    offered.sort();
    let mut expected = vec![blocker_a, blocker_b];
    expected.sort();
    assert_eq!(
        offered, expected,
        "only creatures blocking the attacker are offered, never the bystander"
    );
    r.act(GameAction::SelectCards {
        cards: vec![blocker_a],
    })
    .expect("sacrifice a blocker");
    assert!(
        !on_battlefield(&r, blocker_a),
        "the chosen blocker is sacrificed"
    );
    assert!(on_battlefield(&r, blocker_b) && on_battlefield(&r, bystander));
}
