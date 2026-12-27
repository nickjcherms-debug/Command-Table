//! Runtime tests for spell-cast triggers whose copy is made by a player other
//! than the trigger's controller, and whose retarget grant names that player.
//!
//! Izzet Steam Maze: "Whenever a player casts an instant or sorcery spell, that
//! player copies it. The player may choose new targets for the copy."
//! Hive Mind: "Whenever a player casts an instant or sorcery spell, each other
//! player copies that spell. Each of those players may choose new targets for
//! their copy."
//!
//! CR 707.10: the player who copies a spell controls the copy. CR 707.10c: that
//! player may choose new targets for it when the effect allows. In each test P0
//! controls the trigger source and P1 casts the spell, so P1 (Izzet) or P0 (Hive
//! Mind) is the copier.

use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::game::triggers::drain_order_triggers_with_identity;
use engine::types::ability::TargetRef;
use engine::types::actions::GameAction;
use engine::types::game_state::{CastPaymentMode, WaitingFor};
use engine::types::identifiers::ObjectId;
use engine::types::phase::Phase;
use engine::types::player::PlayerId;

const IZZET_STEAM_MAZE: &str = "Whenever a player casts an instant or sorcery spell, that player copies it. The player may choose new targets for the copy.";
const HIVE_MIND: &str = "Whenever a player casts an instant or sorcery spell, each other player copies that spell. Each of those players may choose new targets for their copy.";
const GAIN: &str = "Target player gains 3 life.";

/// P0 controls `source` and has a vanilla creature spell on the stack, so P1
/// holds priority with `GAIN` in hand. Returns the runner and P1's spell.
fn p1_holds_priority(source_name: &str, source_text: &str) -> (GameRunner, ObjectId) {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    s.add_enchantment_from_oracle(P0, source_name, source_text);
    let bear = s
        .add_creature_to_hand_from_oracle(P0, "Bear", 2, 2, "")
        .id();
    let gain = s.add_spell_to_hand_from_oracle(P1, "Gain", true, GAIN).id();
    let mut runner = s.build();
    cast(&mut runner, bear);
    runner.act(GameAction::PassPriority).expect("P0 passes");
    assert!(
        matches!(runner.state().waiting_for, WaitingFor::Priority { player } if player == P1),
        "P1 must hold priority, got {:?}",
        runner.state().waiting_for
    );
    (runner, gain)
}

fn cast(runner: &mut GameRunner, spell: ObjectId) {
    let card_id = runner.state().objects[&spell].card_id;
    runner
        .act(GameAction::CastSpell {
            object_id: spell,
            card_id,
            targets: vec![],
            payment_mode: CastPaymentMode::Auto,
        })
        .expect("cast must be accepted");
}

fn life(runner: &GameRunner, player: PlayerId) -> i32 {
    runner
        .state()
        .players
        .iter()
        .find(|p| p.id == player)
        .unwrap()
        .life
}

/// Cast P1's spell at P1 and resolve everything. At the copy's retarget prompt
/// the copy's chooser is recorded and the copy is pointed at `copy_target`.
fn run(runner: &mut GameRunner, gain: ObjectId, copy_target: PlayerId) -> Vec<PlayerId> {
    cast(runner, gain);
    let mut retarget_choosers = Vec::new();
    for _ in 0..128 {
        match runner.state().waiting_for.clone() {
            WaitingFor::TargetSelection { .. } | WaitingFor::TriggerTargetSelection { .. } => {
                runner
                    .act(GameAction::ChooseTarget {
                        target: Some(TargetRef::Player(P1)),
                    })
                    .expect("target P1");
            }
            WaitingFor::CopyRetarget { player, .. } => {
                retarget_choosers.push(player);
                runner
                    .act(GameAction::ChooseTarget {
                        target: Some(TargetRef::Player(copy_target)),
                    })
                    .expect("retarget the copy");
            }
            WaitingFor::OrderTriggers { .. } => {
                drain_order_triggers_with_identity(runner.state_mut());
            }
            WaitingFor::Priority { .. } if runner.state().stack.is_empty() => break,
            WaitingFor::Priority { .. } => {
                runner.act(GameAction::PassPriority).expect("pass");
            }
            other => panic!("unexpected prompt {other:?}"),
        }
    }
    retarget_choosers
}

/// CR 707.10 + CR 707.10c: "that player copies it" — the caster (P1), not the
/// Maze's controller, copies the spell and is offered new targets for it.
/// Reverting the copier lift gives the copy to P0; reverting the retarget
/// subject axis keeps the original target and offers no retarget prompt.
#[test]
fn izzet_steam_maze_caster_copies_and_may_retarget() {
    let (mut runner, gain) = p1_holds_priority("Izzet Steam Maze", IZZET_STEAM_MAZE);
    let (p0, p1) = (life(&runner, P0), life(&runner, P1));
    let choosers = run(&mut runner, gain, P0);
    assert_eq!(
        choosers,
        vec![P1],
        "the caster answers the copy's retarget prompt"
    );
    assert_eq!(
        life(&runner, P1) - p1,
        3,
        "the original still gains P1 3 life"
    );
    assert_eq!(
        life(&runner, P0) - p0,
        3,
        "the retargeted copy gains P0 3 life"
    );
}

/// CR 707.10c: the grant is permission, not a requirement — keeping the copy's
/// target sends both gains to P1.
#[test]
fn izzet_steam_maze_copy_may_keep_its_target() {
    let (mut runner, gain) = p1_holds_priority("Izzet Steam Maze", IZZET_STEAM_MAZE);
    let p1 = life(&runner, P1);
    let choosers = run(&mut runner, gain, P1);
    assert_eq!(choosers, vec![P1]);
    assert_eq!(
        life(&runner, P1) - p1,
        6,
        "the spell and its copy both target P1"
    );
}

/// CR 707.10 + CR 707.10c: Hive Mind — each OTHER player (P0 here) copies P1's
/// spell and is offered new targets for their copy. Reverting the retarget
/// subject axis keeps the copy on P1 with no prompt.
#[test]
fn hive_mind_each_other_player_may_retarget_their_copy() {
    let (mut runner, gain) = p1_holds_priority("Hive Mind", HIVE_MIND);
    let (p0, p1) = (life(&runner, P0), life(&runner, P1));
    let choosers = run(&mut runner, gain, P0);
    assert_eq!(
        choosers,
        vec![P0],
        "P0 copies and answers its copy's prompt"
    );
    assert_eq!(life(&runner, P1) - p1, 3);
    assert_eq!(life(&runner, P0) - p0, 3);
}
