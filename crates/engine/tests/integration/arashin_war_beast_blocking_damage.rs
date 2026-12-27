//! Arashin War Beast: "Whenever this creature deals combat damage to one or
//! more blocking creatures, manifest the top card of your library."
//! (CR 509.1g + CR 603.2c.)
//!
//! Before the fix the recipient was dropped, so the trigger fired on combat
//! damage to anything, such as the defending player.

use engine::game::combat::AttackTarget;
use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const ARASHIN_WAR_BEAST: &str = "Whenever this creature deals combat damage to one or more blocking creatures, manifest the top card of your library.";

fn pass_until(r: &mut GameRunner, done: impl Fn(&GameRunner) -> bool) {
    for _ in 0..80 {
        if done(r) {
            return;
        }
        r.act(GameAction::PassPriority).expect("pass priority");
    }
    panic!("never reached: {:?}", r.state().waiting_for);
}

fn library_size(r: &GameRunner) -> usize {
    r.state()
        .objects
        .values()
        .filter(|o| o.owner == P0 && o.zone == Zone::Library)
        .count()
}

fn to_end_of_combat(r: &mut GameRunner) {
    pass_until(r, |r| {
        r.state().phase == Phase::EndCombat || r.state().phase == Phase::PostCombatMain
    });
    r.advance_until_stack_empty();
}

#[test]
fn manifests_after_damaging_a_blocking_creature() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let beast = s
        .add_creature_from_oracle(P0, "Arashin War Beast", 6, 6, ARASHIN_WAR_BEAST)
        .id();
    s.add_card_to_library_top(P0, "Mystery Card");
    let blocker = s.add_vanilla(P1, 1, 1);
    let mut r = s.build();
    let before = library_size(&r);

    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareAttackers { .. })
    });
    r.declare_attackers(&[(beast, AttackTarget::Player(P1))])
        .expect("attack");
    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareBlockers { .. })
    });
    r.declare_blockers(&[(blocker, beast)]).expect("block");
    to_end_of_combat(&mut r);

    assert_eq!(
        r.state().objects[&blocker].zone,
        Zone::Graveyard,
        "reach: the blocker took the damage"
    );
    assert_eq!(
        library_size(&r),
        before - 1,
        "the top card of the library is manifested"
    );
}

#[test]
fn does_not_manifest_after_damaging_the_defending_player() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let beast = s
        .add_creature_from_oracle(P0, "Arashin War Beast", 6, 6, ARASHIN_WAR_BEAST)
        .id();
    s.add_card_to_library_top(P0, "Mystery Card");
    let mut r = s.build();
    let before = library_size(&r);
    let life_before = r.state().players[1].life;

    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareAttackers { .. })
    });
    r.declare_attackers(&[(beast, AttackTarget::Player(P1))])
        .expect("attack");
    to_end_of_combat(&mut r);

    assert_eq!(
        r.state().players[1].life,
        life_before - 6,
        "reach: the player took the damage"
    );
    assert_eq!(
        library_size(&r),
        before,
        "damage to a player is not damage to a blocking creature"
    );
}
