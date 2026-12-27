//! Runtime checks for trigger doublers whose cause is a player action (CR 603.2d),
//! with the doubler's verbatim Oracle text:
//!
//! Krang, the All-Powerful: "If a player drawing a card causes a triggered
//! ability of a permanent you control to trigger, that ability triggers an
//! additional time."
//! Dr. Beverly Crusher: "If you gaining life causes a triggered ability of a
//! permanent you control to trigger, that ability triggers an additional time."
//!
//! Each test runs the same game with and without the doubler, so the extra
//! trigger is the doubler's and nothing else's.

use engine::game::scenario::{GameScenario, P0, P1};
use engine::game::triggers::drain_order_triggers_with_identity;
use engine::types::ability::TargetRef;
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::phase::Phase;
use engine::types::player::PlayerId;

const KRANG: &str = "If a player drawing a card causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.";
const CRUSHER: &str = "If you gaining life causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.";

/// P0 controls `observer` (and `doubler`, if given) and casts `spell` at P1.
/// Returns how much `watched`'s life changed once everything resolved.
fn life_change(
    doubler: Option<(&str, &str)>,
    observer: &str,
    spell: &str,
    watched: PlayerId,
) -> i32 {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    if let Some((name, text)) = doubler {
        s.add_enchantment_from_oracle(P0, name, text);
    }
    s.add_enchantment_from_oracle(P0, "Observer", observer);
    s.add_card_to_library_top(P1, "Card A");
    s.add_card_to_library_top(P1, "Card B");
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Spell", true, spell)
        .id();
    let mut runner = s.build();
    let life = |r: &engine::game::scenario::GameRunner| {
        r.state()
            .players
            .iter()
            .find(|p| p.id == watched)
            .unwrap()
            .life
    };
    let before = life(&runner);
    runner.cast(spell).target_player(P1).commit();
    for _ in 0..64 {
        match runner.state().waiting_for.clone() {
            WaitingFor::TargetSelection { .. } | WaitingFor::TriggerTargetSelection { .. } => {
                runner
                    .act(GameAction::ChooseTarget {
                        target: Some(TargetRef::Player(P1)),
                    })
                    .expect("target P1");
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
    life(&runner) - before
}

/// CR 603.2d: an opponent's draw triggers P0's observer twice under Krang.
#[test]
fn krang_doubles_a_trigger_caused_by_any_player_drawing() {
    let observer = "Whenever a player draws a card, you gain 1 life.";
    let spell = "Target player draws a card.";
    assert_eq!(life_change(None, observer, spell, P0), 1);
    assert_eq!(
        life_change(
            Some(("Krang, the All-Powerful", KRANG)),
            observer,
            spell,
            P0
        ),
        2
    );
}

/// CR 603.2d: P0's life gain triggers P0's observer twice under Dr. Beverly Crusher.
#[test]
fn beverly_crusher_doubles_a_trigger_caused_by_your_life_gain() {
    let observer = "Whenever you gain life, each opponent loses 1 life.";
    let spell = "You gain 2 life.";
    assert_eq!(life_change(None, observer, spell, P1), -1);
    assert_eq!(
        life_change(Some(("Dr. Beverly Crusher", CRUSHER)), observer, spell, P1),
        -2
    );
}

const FELIX: &str = "If a creature you control dealing combat damage to a player causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.";

/// P0 attacks P1 with a 2/2 while controlling `observer` (and Felix, if given).
/// Returns P0's life change once combat and its triggers resolve.
fn combat_life_change(with_felix: bool) -> i32 {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    if with_felix {
        s.add_enchantment_from_oracle(P0, "Felix Five-Boots", FELIX);
    }
    s.add_enchantment_from_oracle(
        P0,
        "Observer",
        "Whenever a creature you control deals combat damage to a player, you gain 1 life.",
    );
    let bear = s.add_creature(P0, "Bear", 2, 2).id();
    let mut runner = s.build();
    let p0 = |r: &engine::game::scenario::GameRunner| {
        r.state().players.iter().find(|p| p.id == P0).unwrap().life
    };
    let before = p0(&runner);
    runner.advance_to_combat();
    runner
        .declare_attackers(&[(bear, engine::game::combat::AttackTarget::Player(P1))])
        .expect("attack");
    runner.combat_damage();
    for _ in 0..64 {
        match runner.state().waiting_for.clone() {
            WaitingFor::OrderTriggers { .. } => {
                drain_order_triggers_with_identity(runner.state_mut());
            }
            WaitingFor::Priority { .. } if runner.state().stack.is_empty() => break,
            WaitingFor::Priority { .. } => {
                runner.act(GameAction::PassPriority).expect("pass");
            }
            _ => break,
        }
    }
    p0(&runner) - before
}

/// CR 603.2d: a controlled creature's combat damage to a player triggers P0's
/// observer twice under Felix Five-Boots.
#[test]
fn felix_doubles_a_trigger_caused_by_combat_damage_to_a_player() {
    assert_eq!(combat_life_change(false), 1);
    assert_eq!(combat_life_change(true), 2);
}
