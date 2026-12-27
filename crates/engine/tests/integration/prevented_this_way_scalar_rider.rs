//! CR 615.5: "… equal to the damage prevented this way" happens when the shield
//! prevents damage, for every prevention shape — not as the spell resolves, when
//! nothing has been prevented yet. Reverse Damage (a chosen source) is covered in
//! `printed_damage_prevention_survives_turn.rs`, Awe Strike in `awe_strike_prevention.rs`.
//!
//! Oracle texts verified against Scryfall 2026-12-27.

use engine::game::effects::deal_damage;
use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::ability::{Effect, QuantityExpr, ResolvedAbility, TargetFilter, TargetRef};
use engine::types::identifiers::ObjectId;
use engine::types::phase::Phase;

/// `source` deals `amount` damage to P0.
fn hit_p0(runner: &mut GameRunner, source: ObjectId, amount: i32) {
    let ability = ResolvedAbility::new(
        Effect::DealDamage {
            amount: QuantityExpr::Fixed { value: amount },
            target: TargetFilter::Any,
            damage_source: None,
            excess: None,
        },
        vec![TargetRef::Player(P0)],
        source,
        P1,
    );
    deal_damage::resolve(runner.state_mut(), &ability, &mut Vec::new()).expect("damage resolves");
}

/// CR 615.7: a depleting shield pays off for exactly what it prevents each time.
#[test]
fn candles_glow_gains_life_for_each_part_of_the_shield_used() {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let bear = scenario.add_creature(P1, "Bear", 2, 2).id();
    let glow = scenario
        .add_spell_to_hand_from_oracle(
            P0,
            "Candles' Glow",
            true,
            "Prevent the next 3 damage that would be dealt to any target this turn. You gain life equal to the damage prevented this way.",
        )
        .id();
    let mut runner = scenario.build();
    let start = runner.life(P0);
    let outcome = runner.cast(glow).target_player(P0).resolve();
    assert_eq!(outcome.life_delta(P0), 0, "nothing is prevented yet");

    hit_p0(&mut runner, bear, 2);
    assert_eq!(runner.life(P0), start + 2, "2 prevented, 2 gained");

    hit_p0(&mut runner, bear, 2);
    assert_eq!(
        runner.life(P0),
        start + 2,
        "the last point is prevented and gained, the other is dealt"
    );
}

/// CR 615.1a: an unbounded shield pays off every time it prevents damage.
#[test]
fn chant_of_vitu_ghazi_gains_life_for_every_prevented_event() {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let bear = scenario.add_creature(P1, "Bear", 2, 2).id();
    let ogre = scenario.add_creature(P1, "Ogre", 3, 3).id();
    let chant = scenario
        .add_spell_to_hand_from_oracle(
            P0,
            "Chant of Vitu-Ghazi",
            true,
            "Prevent all damage that would be dealt by creatures this turn. You gain life equal to the damage prevented this way.",
        )
        .id();
    let mut runner = scenario.build();
    let start = runner.life(P0);
    let outcome = runner.cast(chant).resolve();
    assert_eq!(outcome.life_delta(P0), 0, "nothing is prevented yet");

    hit_p0(&mut runner, bear, 2);
    hit_p0(&mut runner, ogre, 3);
    assert_eq!(runner.life(P0), start + 5);
}
