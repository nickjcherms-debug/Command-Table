//! `GameState::unimplemented_oracle_ids` names each card with unread rules text that a
//! resolving spell or ability reached this game, and no card that merely carries an
//! engine placeholder. Deck Lab drops every game that lists one from a deck's win rate,
//! so a missed card counts a game that proves nothing and a false one throws a good
//! game away.

use std::collections::BTreeSet;

use engine::game::scenario::{GameScenario, P0, P1};
use engine::game::scenario_db::GameScenarioDbExt;
use engine::types::identifiers::ObjectId;
use engine::types::mana::{ManaType, ManaUnit};
use engine::types::phase::Phase;
use engine::types::zones::Zone;

use crate::support::shared_card_db;

/// Casts `name` from P0's hand, at P1's Grizzly Bears when it takes a target, and
/// returns what the game recorded with the zone the card ended in.
fn cast(name: &str, mana: &[ManaType], target: bool) -> Option<(BTreeSet<String>, Zone)> {
    let db = shared_card_db()?;
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let bears = scenario.add_real_card(P1, "Grizzly Bears", Zone::Battlefield, db);
    let card = scenario.add_real_card(P0, name, Zone::Hand, db);
    let pool = mana
        .iter()
        .map(|&color| ManaUnit::new(color, ObjectId(0), false, vec![]))
        .collect();
    scenario.with_mana_pool(P0, pool);
    let mut runner = scenario.build();
    let mut spell = runner.cast(card);
    if target {
        spell = spell.target_object(bears);
    }
    let outcome = spell.resolve();
    let state = outcome.state();
    Some((
        state.unimplemented_oracle_ids.clone(),
        state.objects[&card].zone,
    ))
}

/// The record of a game that reached `name`'s unread text and no other card's.
fn only(name: &str) -> BTreeSet<String> {
    let oracle_id = shared_card_db()
        .and_then(|db| db.get_face_by_name(name))
        .and_then(|face| face.scryfall_oracle_id.clone())
        .expect("the card has an oracle id");
    BTreeSet::from([oracle_id])
}

/// Channel: "Until end of turn, any time you could activate a mana ability, you may
/// pay 1 life. If you do, add {C}." Its spell ability opens with unread text and has
/// no target, so it must not be taken for the empty carrier of a permanent spell and
/// dropped as the cast is completed.
#[test]
fn a_spell_whose_whole_ability_is_unread_is_recorded() {
    let Some((recorded, zone)) = cast("Channel", &[ManaType::Green; 2], false) else {
        return;
    };
    assert_eq!(zone, Zone::Graveyard, "reach: the spell resolved");
    assert_eq!(recorded, only("Channel"));
}

/// Henge Walker: "Adamant — If at least three mana of the same color was spent to cast
/// this spell, this creature enters with a +1/+1 counter on it." The unread line rides
/// on a permanent spell, which must still enter the battlefield.
#[test]
fn a_creature_spell_with_an_unread_line_enters_and_is_recorded() {
    let Some((recorded, zone)) = cast("Henge Walker", &[ManaType::Colorless; 3], false) else {
        return;
    };
    assert_eq!(zone, Zone::Battlefield, "reach: the creature resolved");
    assert_eq!(recorded, only("Henge Walker"));
}

/// Absolving Lammasu: "When this creature dies, you gain 3 life and suspect up to one
/// target creature an opponent controls." CR 704.5d: a token copy of it has ceased to
/// exist by the time that unread trigger resolves, and the card is still named.
#[test]
fn a_token_that_ceased_to_exist_is_recorded() {
    let Some(db) = shared_card_db() else {
        return;
    };
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let lammasu = scenario.add_real_card(P1, "Absolving Lammasu", Zone::Battlefield, db);
    let murder = scenario.add_real_card(P0, "Murder", Zone::Hand, db);
    let pool = [ManaType::Black; 3]
        .map(|color| ManaUnit::new(color, ObjectId(0), false, vec![]))
        .to_vec();
    scenario.with_mana_pool(P0, pool);
    let mut runner = scenario.build();
    runner
        .state_mut()
        .objects
        .get_mut(&lammasu)
        .expect("placed above")
        .is_token = true;
    runner.cast(murder).target_object(lammasu).resolve();
    runner.advance_until_stack_empty();
    assert!(
        !runner.state().objects.contains_key(&lammasu),
        "reach: the token died and ceased to exist"
    );
    assert_eq!(
        runner.state().unimplemented_oracle_ids,
        only("Absolving Lammasu")
    );
}

/// CR 303.4a: Pacifism's spell ability is an engine placeholder that only carries the
/// target its enchant ability declares. It does nothing by design and is no gap.
#[test]
fn an_aura_spell_is_not_recorded() {
    let Some((recorded, zone)) = cast("Pacifism", &[ManaType::White; 2], true) else {
        return;
    };
    assert_eq!(zone, Zone::Battlefield, "reach: the Aura resolved");
    assert_eq!(recorded, BTreeSet::new());
}

#[test]
fn a_creature_spell_with_no_ability_is_not_recorded() {
    let Some((recorded, zone)) = cast("Grizzly Bears", &[ManaType::Green; 2], false) else {
        return;
    };
    assert_eq!(zone, Zone::Battlefield, "reach: the creature resolved");
    assert_eq!(recorded, BTreeSet::new());
}
