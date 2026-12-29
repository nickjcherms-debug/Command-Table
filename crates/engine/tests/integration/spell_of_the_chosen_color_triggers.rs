//! "Whenever you cast a spell of the chosen color, …" (Diamond Knight,
//! Diamond Mare, Prism Ring) and "Whenever a player casts a spell of the
//! chosen color, …" (Curse of Wizardry). CR 105.4 + CR 607.2d.
//!
//! Before the fix the color was dropped and the trigger fired on every spell.

use engine::game::object_reads::Reader;
use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::game::scenario_db::GameScenarioDbExt;
use engine::types::ability::ChosenAttribute;
use engine::types::counter::CounterType;
use engine::types::mana::{ManaColor, ManaType, ManaUnit};
use engine::types::phase::Phase;
use engine::types::zones::Zone;
use engine::types::ObjectId;

use crate::support::shared_card_db;

const DIAMOND_KNIGHT: &str = "Vigilance\nAs this creature enters, choose a color.\nWhenever you cast a spell of the chosen color, put a +1/+1 counter on this creature.";
const CURSE_OF_WIZARDRY: &str = "As this enchantment enters, choose a color.\nWhenever a player casts a spell of the chosen color, that player loses 1 life.";

fn fund(runner: &mut GameRunner, mana: ManaType) {
    let _ = runner
        .state_mut()
        .add_mana_to_pool(P0, ManaUnit::new(mana, ObjectId(0), false, Vec::new()));
}

fn choose_red(runner: &mut GameRunner, source: ObjectId) {
    runner
        .state_mut()
        .objects
        .get_mut(&source)
        .unwrap()
        .chosen_attributes
        .push(ChosenAttribute::Color(ManaColor::Red));
}

#[test]
fn diamond_knight_grows_only_on_spells_of_the_chosen_color() {
    let db = shared_card_db().expect("integration fixture");
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let knight = scenario
        .add_creature_from_oracle(P0, "Diamond Knight", 1, 1, DIAMOND_KNIGHT)
        .id();
    let bear = scenario.add_vanilla(P0, 2, 2);
    let bolt = scenario.add_real_card(P0, "Lightning Bolt", Zone::Hand, db);
    let growth = scenario.add_real_card(P0, "Giant Growth", Zone::Hand, db);
    let mut runner = scenario.build();
    choose_red(&mut runner, knight);
    let counters = |r: &GameRunner| {
        r.state().objects[&knight]
            .counters(Reader::Outside)
            .get(&CounterType::Plus1Plus1)
            .copied()
            .unwrap_or(0)
    };

    fund(&mut runner, ManaType::Green);
    runner.cast(growth).target_object(bear).resolve();
    assert_eq!(
        counters(&runner),
        0,
        "a green spell is not the chosen color"
    );

    fund(&mut runner, ManaType::Red);
    runner.cast(bolt).target_player(P1).resolve();
    assert_eq!(counters(&runner), 1, "a red spell grows the Knight");
}

#[test]
fn curse_of_wizardry_drains_only_casters_of_the_chosen_color() {
    let db = shared_card_db().expect("integration fixture");
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let curse = scenario
        .add_enchantment_from_oracle(P1, "Curse of Wizardry", CURSE_OF_WIZARDRY)
        .id();
    let bear = scenario.add_vanilla(P0, 2, 2);
    let bolt = scenario.add_real_card(P0, "Lightning Bolt", Zone::Hand, db);
    let growth = scenario.add_real_card(P0, "Giant Growth", Zone::Hand, db);
    let mut runner = scenario.build();
    choose_red(&mut runner, curse);
    let life = |r: &GameRunner| r.state().players[0].life;
    let start = life(&runner);

    fund(&mut runner, ManaType::Green);
    runner.cast(growth).target_object(bear).resolve();
    assert_eq!(life(&runner), start, "a green spell does not drain");

    fund(&mut runner, ManaType::Red);
    runner.cast(bolt).target_player(P1).resolve();
    assert_eq!(life(&runner), start - 1, "a red spell drains its caster");
}
