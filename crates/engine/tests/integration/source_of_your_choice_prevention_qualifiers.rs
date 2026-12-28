//! CR 609.7 + CR 609.7a + CR 609.7b: prevention shields from "a [qualified]
//! source of your choice". The player chooses one source as the ability
//! resolves; only sources with the stated quality may be chosen, and the shield
//! prevents damage from that source alone.
//!
//! Each card here used to drop the source choice, so its shield prevented damage
//! from every source. Every assertion drives the printed ability through the
//! action pipeline: activation, resolution, source choice, then real damage.

use engine::game::object_reads::Reader;
use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::ability::{AbilityKind, ChosenAttribute, Effect, TargetRef};
use engine::types::actions::GameAction;
use engine::types::game_state::{CastPaymentMode, ExileLink, ExileLinkKind, WaitingFor};
use engine::types::identifiers::ObjectId;
use engine::types::mana::{ManaColor, ManaType, ManaUnit};
use engine::types::phase::Phase;
use engine::types::player::PlayerId;

// Verbatim Oracle text.
const GREATER_REALM: &str = "{1}{W}: The next time a black or red source of your choice would deal damage to you this turn, prevent that damage.";
const STORY_CIRCLE: &str = "As this enchantment enters, choose a color.\n{W}: The next time a source of your choice of the chosen color would deal damage to you this turn, prevent that damage.";
const AURIOK_REPLICA: &str =
    "{W}, Sacrifice this creature: Prevent all damage a source of your choice would deal to you this turn.";
const BURRENTON: &str = "Protection from red\nSacrifice this creature: Prevent all damage a red source of your choice would deal this turn.";
const MOURNERS_SHIELD: &str = "Imprint — When this artifact enters, you may exile target card from a graveyard.\n{2}, {T}: Prevent all damage that would be dealt this turn by a source of your choice that shares a color with the exiled card.";
const PINGER: &str = "{1}{R}: This creature deals 1 damage to any target.";

fn add_mana(runner: &mut GameRunner, player: PlayerId, color: ManaType, count: usize) {
    for _ in 0..count {
        runner
            .state_mut()
            .add_mana_to_pool(player, ManaUnit::new(color, ObjectId(0), false, vec![]));
    }
}

/// A P1 creature that can deal 1 damage to any target, of the given color.
fn add_pinger(scenario: &mut GameScenario, name: &str, color: ManaColor) -> ObjectId {
    scenario
        .add_creature_from_oracle(P1, name, 1, 5, PINGER)
        .with_color(vec![color])
        .id()
}

fn ping(runner: &mut GameRunner, source: ObjectId, target: TargetRef) {
    let index = runner.state().objects[&source]
        .abilities
        .iter()
        .position(|a| {
            a.kind == AbilityKind::Activated
                && matches!(a.effect.as_ref(), Effect::DealDamage { .. })
        })
        .expect("pinger exposes its damage activation");
    if !matches!(runner.state().waiting_for, WaitingFor::Priority { player } if player == P1) {
        runner.act(GameAction::PassPriority).expect("pass to P1");
    }
    add_mana(runner, P1, ManaType::Red, 2);
    let activation = runner.activate(source, index);
    match target {
        TargetRef::Player(player) => activation.target_player(player).resolve(),
        TargetRef::Object(object) => activation.target_object(object).resolve(),
    };
}

/// Activate `host`'s prevention ability, resolve it, check the offered sources,
/// and choose `chosen`.
fn shield_from(
    runner: &mut GameRunner,
    host: ObjectId,
    offered: &[ObjectId],
    not_offered: &[ObjectId],
    chosen: ObjectId,
) {
    let index = runner.state().objects[&host]
        .abilities
        .iter()
        .position(|a| {
            a.kind == AbilityKind::Activated
                && matches!(a.effect.as_ref(), Effect::PreventDamage { .. })
        })
        .expect("host exposes the prevention activation");
    runner
        .act(GameAction::ActivateAbility {
            source_id: host,
            ability_index: index,
            payment_mode: CastPaymentMode::Auto,
        })
        .expect("activate the prevention ability");
    for _ in 0..8 {
        match runner.state().waiting_for.clone() {
            WaitingFor::DamageSourceChoice { .. } => break,
            // A sacrifice-self cost has only one choice.
            WaitingFor::PayCost { choices, .. } => {
                runner
                    .act(GameAction::SelectCards {
                        cards: vec![choices[0]],
                    })
                    .expect("pay the cost");
            }
            _ => {
                runner.act(GameAction::PassPriority).expect("resolve");
            }
        }
    }
    let WaitingFor::DamageSourceChoice { options, .. } = runner.state().waiting_for.clone() else {
        panic!(
            "resolution must prompt for the damage source, got {:?}",
            runner.state().waiting_for
        );
    };
    for id in offered {
        assert!(options.contains(id), "{id:?} must be a legal source choice");
    }
    for id in not_offered {
        assert!(
            !options.contains(id),
            "{id:?} must NOT be a legal source choice"
        );
    }
    runner
        .act(GameAction::ChooseDamageSource { source: chosen })
        .expect("choose the source");
}

/// Greater Realm of Preservation: only black or red sources may be chosen.
#[test]
fn black_or_red_source_choice_offers_only_those_colors() {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let realm = scenario
        .add_enchantment_from_oracle(P0, "Greater Realm of Preservation", GREATER_REALM)
        .id();
    let black = add_pinger(&mut scenario, "Black Pinger", ManaColor::Black);
    let red = add_pinger(&mut scenario, "Red Pinger", ManaColor::Red);
    let green = add_pinger(&mut scenario, "Green Pinger", ManaColor::Green);
    let mut runner = scenario.build();
    add_mana(&mut runner, P0, ManaType::White, 2);

    shield_from(&mut runner, realm, &[black, red], &[green], red);

    ping(&mut runner, green, TargetRef::Player(P0));
    assert_eq!(
        runner.state().players[0].life,
        19,
        "unchosen source still deals damage"
    );
    ping(&mut runner, red, TargetRef::Player(P0));
    assert_eq!(
        runner.state().players[0].life,
        19,
        "chosen source's damage is prevented"
    );
}

/// Story Circle: only sources of the color chosen as it entered may be chosen.
#[test]
fn chosen_color_source_choice_follows_the_enchantments_color() {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let circle = scenario
        .add_enchantment_from_oracle(P0, "Story Circle", STORY_CIRCLE)
        .id();
    let blue = add_pinger(&mut scenario, "Blue Pinger", ManaColor::Blue);
    let red = add_pinger(&mut scenario, "Red Pinger", ManaColor::Red);
    let mut runner = scenario.build();
    runner
        .state_mut()
        .objects
        .get_mut(&circle)
        .unwrap()
        .chosen_attributes
        .push(ChosenAttribute::Color(ManaColor::Blue));
    add_mana(&mut runner, P0, ManaType::White, 1);

    shield_from(&mut runner, circle, &[blue], &[red], blue);

    ping(&mut runner, red, TargetRef::Player(P0));
    assert_eq!(
        runner.state().players[0].life,
        19,
        "a red source is not covered"
    );
    ping(&mut runner, blue, TargetRef::Player(P0));
    assert_eq!(
        runner.state().players[0].life,
        19,
        "the chosen blue source is prevented"
    );
}

/// Auriok Replica: any source may be chosen; only that one is prevented.
#[test]
fn bare_source_choice_prevents_only_the_chosen_source() {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let replica = scenario
        .add_creature_from_oracle(P0, "Auriok Replica", 2, 2, AURIOK_REPLICA)
        .id();
    let red = add_pinger(&mut scenario, "Red Pinger", ManaColor::Red);
    let green = add_pinger(&mut scenario, "Green Pinger", ManaColor::Green);
    let mut runner = scenario.build();
    add_mana(&mut runner, P0, ManaType::White, 1);

    shield_from(&mut runner, replica, &[red, green], &[], red);

    ping(&mut runner, green, TargetRef::Player(P0));
    assert_eq!(
        runner.state().players[0].life,
        19,
        "unchosen source still deals damage"
    );
    ping(&mut runner, red, TargetRef::Player(P0));
    assert_eq!(
        runner.state().players[0].life,
        19,
        "chosen source's damage is prevented"
    );
}

/// Burrenton Forge-Tender: "would deal this turn" names no recipient, so the
/// chosen red source's damage to anything is prevented.
#[test]
fn recipientless_source_choice_prevents_damage_to_creatures_too() {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let tender = scenario
        .add_creature_from_oracle(P0, "Burrenton Forge-Tender", 1, 1, BURRENTON)
        .id();
    let ally = scenario.add_creature(P0, "Ally", 0, 5).id();
    let red = add_pinger(&mut scenario, "Red Pinger", ManaColor::Red);
    let green = add_pinger(&mut scenario, "Green Pinger", ManaColor::Green);
    let mut runner = scenario.build();

    shield_from(&mut runner, tender, &[red], &[green], red);

    ping(&mut runner, green, TargetRef::Object(ally));
    assert_eq!(
        runner.state().objects[&ally].damage_marked(Reader::Outside),
        1
    );
    ping(&mut runner, red, TargetRef::Object(ally));
    assert_eq!(
        runner.state().objects[&ally].damage_marked(Reader::Outside),
        1,
        "the chosen red source's damage to a creature is prevented"
    );
}

/// Mourner's Shield: only a source sharing a color with the imprinted card may be
/// chosen (CR 609.7b + CR 105.2c); damage from it is prevented, other damage is
/// not. Before the fix the qualifier was dropped and the shield prevented all
/// damage dealt that turn, with no source choice at all.
#[test]
fn shares_a_color_with_the_exiled_card_limits_the_source_choice() {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let shield = scenario
        .add_artifact_from_oracle(P0, "Mourner's Shield", MOURNERS_SHIELD)
        .id();
    let imprinted = scenario
        .add_creature_to_exile(P1, "Imprinted Red Card", 1, 1)
        .with_color(vec![ManaColor::Red])
        .id();
    let red = add_pinger(&mut scenario, "Red Pinger", ManaColor::Red);
    let green = add_pinger(&mut scenario, "Green Pinger", ManaColor::Green);
    let mut runner = scenario.build();
    runner.state_mut().exile_links.push(ExileLink {
        source_id: shield,
        exiled_id: imprinted,
        kind: ExileLinkKind::TrackedBySource,
        supplier: None,
    });
    add_mana(&mut runner, P0, ManaType::Colorless, 2);

    shield_from(&mut runner, shield, &[red], &[green], red);

    ping(&mut runner, green, TargetRef::Player(P0));
    assert_eq!(
        runner.state().players[0].life,
        19,
        "a green source is not covered"
    );
    ping(&mut runner, red, TargetRef::Player(P0));
    assert_eq!(
        runner.state().players[0].life,
        19,
        "the red source is prevented"
    );
}
