//! Rescue from the Underworld — "the sacrificed card" returns with the target.
//!
//! Verbatim Oracle:
//!   As an additional cost to cast this spell, sacrifice a creature.
//!   Choose target creature card in your graveyard. Return that card and the
//!   sacrificed card to the battlefield under your control at the beginning of
//!   your next upkeep. Exile Rescue from the Underworld.
//!
//! CR 400.7j: the spell's effects can find the object its cost put into the
//! graveyard. CR 608.2k: "the sacrificed card" is that untargeted cost-paid
//! object. CR 603.7c: the delayed return still finds it at the next upkeep if it
//! is still in the graveyard, and does not find it once it has left.
//!
//! Revert map: without the parser carry-forward the second object parses as
//! `Unimplemented("the sacrificed card")`; without the delayed-trigger carry of
//! the cost-paid object the upkeep return finds nothing. Either way the
//! sacrificed creature stays in the graveyard and the first test fails.

use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::ability::TargetRef;
use engine::types::actions::GameAction;
use engine::types::game_state::{CastPaymentMode, WaitingFor};
use engine::types::identifiers::ObjectId;
use engine::types::mana::{ManaCost, ManaCostShard, ManaType, ManaUnit};
use engine::types::phase::Phase;
use engine::types::zones::Zone;
use engine::types::PayCostKind;

const RESCUE_ORACLE: &str = "As an additional cost to cast this spell, sacrifice a creature.\n\
     Choose target creature card in your graveyard. Return that card and the sacrificed card \
     to the battlefield under your control at the beginning of your next upkeep. Exile Rescue \
     from the Underworld.";

fn setup() -> (GameRunner, ObjectId, ObjectId, ObjectId) {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    // Both players draw before the caster's next upkeep returns anything.
    for player in [P0, P1] {
        scenario.with_library_top(player, &["Library Card A", "Library Card B"]);
    }
    scenario.with_mana_pool(
        P0,
        (0..5)
            .map(|i| {
                let color = if i == 0 {
                    ManaType::Black
                } else {
                    ManaType::Colorless
                };
                ManaUnit::new(color, ObjectId(0), false, vec![])
            })
            .collect(),
    );
    let rescue = scenario
        .add_spell_to_hand_from_oracle(P0, "Rescue from the Underworld", true, RESCUE_ORACLE)
        .with_mana_cost(ManaCost::Cost {
            shards: vec![ManaCostShard::Black],
            generic: 4,
        })
        .id();
    let victim = scenario.add_creature(P0, "Sacrificed Bear", 2, 2).id();
    let buried = scenario
        .add_creature_to_graveyard(P0, "Buried Ogre", 3, 3)
        .id();
    (scenario.build(), rescue, victim, buried)
}

/// Cast Rescue sacrificing `victim` and targeting `buried`, to full resolution.
fn cast_rescue(runner: &mut GameRunner, rescue: ObjectId, victim: ObjectId, buried: ObjectId) {
    let card_id = runner.state().objects[&rescue].card_id;
    runner
        .act(GameAction::CastSpell {
            object_id: rescue,
            card_id,
            targets: vec![],
            payment_mode: CastPaymentMode::Auto,
        })
        .expect("casting Rescue from the Underworld must succeed");
    for _ in 0..20 {
        match runner.state().waiting_for.clone() {
            WaitingFor::PayCost {
                kind: PayCostKind::Sacrifice,
                ..
            } => {
                runner
                    .act(GameAction::SelectCards {
                        cards: vec![victim],
                    })
                    .expect("sacrificing the victim must succeed");
            }
            WaitingFor::TargetSelection { .. } => {
                runner
                    .act(GameAction::SelectTargets {
                        targets: vec![TargetRef::Object(buried)],
                    })
                    .expect("targeting the graveyard creature must succeed");
            }
            WaitingFor::Priority { .. } => {
                if runner.state().stack.is_empty() || runner.act(GameAction::PassPriority).is_err()
                {
                    break;
                }
            }
            other => panic!("unexpected waiting state during the cast: {other:?}"),
        }
    }
    assert!(
        runner.state().stack.is_empty(),
        "Rescue must be fully resolved"
    );
    assert_eq!(runner.state().objects[&victim].zone, Zone::Graveyard);
    assert_eq!(runner.state().objects[&rescue].zone, Zone::Exile);
}

/// Advance through the opponent's turn to the caster's next upkeep and resolve
/// the delayed returns there. The parser emits one delayed trigger per returned
/// object, so the caster orders them first.
fn advance_past_next_upkeep(runner: &mut GameRunner) {
    for phase in [Phase::Upkeep, Phase::Draw, Phase::Upkeep] {
        runner.advance_to_phase(phase);
    }
    assert_eq!(
        runner.state().active_player,
        P0,
        "must reach the caster's upkeep"
    );
    runner.advance_until_stack_empty();
    assert_eq!(runner.state().phase, Phase::Upkeep);
}

#[test]
fn both_the_target_and_the_sacrificed_card_return_at_next_upkeep() {
    let (mut runner, rescue, victim, buried) = setup();
    cast_rescue(&mut runner, rescue, victim, buried);
    // Nothing returns before the delayed trigger fires.
    assert_eq!(runner.state().objects[&buried].zone, Zone::Graveyard);

    advance_past_next_upkeep(&mut runner);

    for (id, what) in [(buried, "the target"), (victim, "the sacrificed card")] {
        let obj = &runner.state().objects[&id];
        assert_eq!(
            obj.zone,
            Zone::Battlefield,
            "{what} must return at the next upkeep"
        );
        assert_eq!(
            obj.controller, P0,
            "{what} must return under the caster's control"
        );
    }
}

/// CR 603.7c + CR 400.7: once the sacrificed card has left the graveyard it is a
/// new object, and the delayed return no longer finds it.
#[test]
fn sacrificed_card_that_left_the_graveyard_is_not_returned() {
    let (mut runner, rescue, victim, buried) = setup();
    cast_rescue(&mut runner, rescue, victim, buried);

    // Exile the sacrificed card from the graveyard before the upkeep.
    let mut events = Vec::new();
    engine::game::zones::move_to_zone(runner.state_mut(), victim, Zone::Exile, &mut events);

    advance_past_next_upkeep(&mut runner);

    assert_eq!(runner.state().objects[&buried].zone, Zone::Battlefield);
    assert_eq!(
        runner.state().objects[&victim].zone,
        Zone::Exile,
        "a sacrificed card that left the graveyard must not be returned"
    );
}
