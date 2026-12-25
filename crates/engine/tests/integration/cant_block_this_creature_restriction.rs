//! CR 509.1b: "Target creature can't block this creature this turn." (Duct
//! Crawler and its cycle) bars the chosen creature from blocking THIS creature
//! only. It used to lower to a blanket "can't block", so the target couldn't
//! block anything. Driven through the real activation, attack and block
//! pipeline (CR 611.2a).
use engine::game::combat::AttackTarget;
use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::game_state::WaitingFor;
use engine::types::identifiers::ObjectId;
use engine::types::mana::{ManaType, ManaUnit};
use engine::types::phase::Phase;

/// Duct Crawler's Oracle text, verbatim.
const DUCT_CRAWLER: &str = "{1}{R}: Target creature can't block this creature this turn.";

fn add_mana(runner: &mut GameRunner, ty: ManaType, count: usize) {
    for _ in 0..count {
        let unit = ManaUnit::new(ty, ObjectId(0), false, vec![]);
        runner.state_mut().players[0].mana_pool.add(unit);
    }
}

fn attack_and_reach_declare_blockers(runner: &mut GameRunner, attackers: &[ObjectId]) {
    runner.pass_both_players();
    let attacks: Vec<_> = attackers
        .iter()
        .map(|&id| (id, AttackTarget::Player(P1)))
        .collect();
    runner
        .declare_attackers(&attacks)
        .expect("DeclareAttackers should succeed");
    if matches!(runner.state().waiting_for, WaitingFor::Priority { .. }) {
        runner.pass_both_players();
    }
}

struct Board {
    runner: GameRunner,
    crawler: ObjectId,
    bears: ObjectId,
    blocker: ObjectId,
}

fn board() -> Board {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let crawler = scenario
        .add_creature(P0, "Duct Crawler", 1, 1)
        .from_oracle_text(DUCT_CRAWLER)
        .id();
    let bears = scenario.add_creature(P0, "Grizzly Bears", 2, 2).id();
    let blocker = scenario.add_creature(P1, "Hill Giant", 3, 3).id();
    Board {
        runner: scenario.build(),
        crawler,
        bears,
        blocker,
    }
}

/// CR 509.1b: after the ability resolves, the target can't block Duct Crawler
/// but can still block another attacker.
#[test]
fn target_cant_block_this_creature_but_can_block_others() {
    let Board {
        mut runner,
        crawler,
        bears,
        blocker,
    } = board();
    add_mana(&mut runner, ManaType::Red, 2);
    let outcome = runner.activate(crawler, 0).target_object(blocker).resolve();
    assert_eq!(outcome.stack_size(), 0, "reach guard: the ability resolved");
    assert_eq!(
        outcome.mana_pool_total(P0),
        0,
        "reach guard: {{1}}{{R}} was paid"
    );
    eprintln!(
        "DEBUG statics {:?}",
        runner.state().objects[&crawler]
            .static_definitions
            .iter_all()
            .map(|d| format!("{:?}", d.mode))
            .collect::<Vec<_>>()
    );
    eprintln!(
        "DEBUG tces {:?}",
        runner
            .state()
            .transient_continuous_effects
            .iter()
            .map(|t| format!("{:?} | {:?}", t.affected, t.modifications))
            .collect::<Vec<_>>()
    );

    attack_and_reach_declare_blockers(&mut runner, &[crawler, bears]);
    assert!(
        runner.declare_blockers(&[(blocker, crawler)]).is_err(),
        "the target can't block Duct Crawler this turn"
    );
    assert!(
        runner.declare_blockers(&[(blocker, bears)]).is_ok(),
        "the target can still block a different attacker"
    );
}

/// Reach guard for the test above: without the ability, the same block of Duct
/// Crawler is legal, so the refusal there comes from the restriction.
#[test]
fn without_the_ability_the_block_is_legal() {
    let Board {
        mut runner,
        crawler,
        bears,
        blocker,
    } = board();
    attack_and_reach_declare_blockers(&mut runner, &[crawler, bears]);
    assert!(runner.declare_blockers(&[(blocker, crawler)]).is_ok());
}
