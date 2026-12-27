//! "Players can't cast spells with the same name as the exiled card."
//! (Exclusion Ritual; Ashiok's Erasure and Circu share the shape.)
//! CR 101.2 + CR 201.2 + CR 607.2a.
//!
//! Before the fix the name limit was dropped and the static stopped every
//! spell from being cast.

use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::game::scenario_db::GameScenarioDbExt;
use engine::types::game_state::{ExileLink, ExileLinkKind};
use engine::types::mana::{ManaType, ManaUnit};
use engine::types::phase::Phase;
use engine::types::zones::Zone;
use engine::types::ObjectId;

use crate::support::shared_card_db;

const EXCLUSION_RITUAL: &str =
    "Imprint — When this enchantment enters, exile target nonland permanent.\n\
Players can't cast spells with the same name as the exiled card.";

fn fund_red(runner: &mut GameRunner) {
    let _ = runner.state_mut().add_mana_to_pool(
        P0,
        ManaUnit::new(ManaType::Red, ObjectId(0), false, Vec::new()),
    );
}

#[test]
fn only_spells_named_like_the_exiled_card_are_prohibited() {
    let db = shared_card_db().expect("integration fixture");
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let ritual = scenario
        .add_enchantment_from_oracle(P0, "Exclusion Ritual", EXCLUSION_RITUAL)
        .id();
    let exiled = scenario.add_real_card(P1, "Lightning Bolt", Zone::Exile, db);
    let bolt = scenario.add_real_card(P0, "Lightning Bolt", Zone::Hand, db);
    let shock = scenario.add_real_card(P0, "Shock", Zone::Hand, db);
    let mut runner = scenario.build();
    runner.state_mut().exile_links.push(ExileLink {
        source_id: ritual,
        exiled_id: exiled,
        kind: ExileLinkKind::TrackedBySource,
        supplier: None,
    });

    fund_red(&mut runner);
    assert!(
        runner.cast(bolt).target_player(P1).try_resolve().is_err(),
        "a spell named like the exiled card can't be cast"
    );
    assert_eq!(runner.state().objects[&bolt].zone, Zone::Hand);

    runner.cast(shock).target_player(P1).resolve();
    assert_eq!(
        runner.state().objects[&shock].zone,
        Zone::Graveyard,
        "a spell with another name is cast normally"
    );
}
