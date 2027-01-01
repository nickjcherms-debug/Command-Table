//! The Station prompt's contract (CR 702.184a): what `WaitingFor::StationTarget`
//! carries, what one answer may list, and that a single pick behaves as one
//! activation that leaves the activator with priority.
//!
//! Cards, verbatim:
//! - The Eternity Elevator: "{T}: Add {C}{C}{C}. / Station (Tap another creature
//!   you control: Put charge counters equal to its power on this Spacecraft.
//!   Station only as a sorcery.) / 20+ / {T}: Add X mana of any one color, where
//!   X is the number of charge counters on The Eternity Elevator."
//! - Stoic Star-Captain (2/3): "Each creature you control crews Vehicles and
//!   stations permanents as though its power were 2 greater.\nExhaust — {1}{W}:
//!   Seek a Spacecraft card."
//! - Grizzly Bears: a vanilla 2/2.
//! - "Hollow Husk" (-3/1) is synthetic: no printed creature has negative printed power; it stands in for a creature shrunk below 0 power by a -N/-0 effect, the case the ruling "If the tapped creature has negative power, no charge counters are put onto or removed from the permanent with station." (R-b) covers.

use std::collections::HashMap;

use engine::database::card_db::CardDatabase;
use engine::game::engine::EngineError;
use engine::game::layers::evaluate_layers;
use engine::game::object_reads::Reader;
use engine::game::scenario::{GameRunner, GameScenario, P0};
use engine::game::scenario_db::GameScenarioDbExt;
use engine::types::ability::KeywordAction;
use engine::types::actions::GameAction;
use engine::types::counter::CounterType;
use engine::types::events::GameEvent;
use engine::types::game_state::{StackEntryKind, WaitingFor};
use engine::types::identifiers::ObjectId;
use engine::types::phase::Phase;
use engine::types::zones::Zone;

fn db() -> &'static CardDatabase {
    crate::support::shared_card_db().expect("integration card fixture")
}

fn charge() -> CounterType {
    CounterType::Generic("charge".to_string())
}

struct Board {
    runner: GameRunner,
    elevator: ObjectId,
    bears: ObjectId,
    captain: ObjectId,
    husk: Option<ObjectId>,
}

/// P0's precombat main phase with The Eternity Elevator, Grizzly Bears and
/// Stoic Star-Captain, plus a -3/1 creature when `with_husk`.
fn board(with_husk: bool) -> Board {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let elevator = scenario.add_real_card(P0, "The Eternity Elevator", Zone::Battlefield, db());
    let bears = scenario.add_real_card(P0, "Grizzly Bears", Zone::Battlefield, db());
    let captain = scenario.add_real_card(P0, "Stoic Star-Captain", Zone::Battlefield, db());
    let husk = with_husk.then(|| scenario.add_creature(P0, "Hollow Husk", -3, 1).id());
    let mut runner = scenario.build();
    // scenario.build() does not evaluate layers, and Stoic Star-Captain's +2 is a layer-6 grant.
    runner.state_mut().layers_dirty.mark_full();
    evaluate_layers(runner.state_mut());
    Board {
        runner,
        elevator,
        bears,
        captain,
        husk,
    }
}

fn station(spacecraft_id: ObjectId, creature_ids: Vec<ObjectId>) -> GameAction {
    GameAction::ActivateStation {
        spacecraft_id,
        creature_ids,
    }
}

fn open_prompt(runner: &mut GameRunner, elevator: ObjectId) -> WaitingFor {
    runner
        .act(station(elevator, vec![]))
        .expect("CR 702.184a: Station is activatable as a sorcery");
    let prompt = runner.state().waiting_for.clone();
    assert!(
        matches!(prompt, WaitingFor::StationTarget { player: P0, spacecraft_id, .. } if spacecraft_id == elevator),
        "expected the station prompt, got {prompt:?}"
    );
    prompt
}

/// CR 702.184a + CR 702.184c: the prompt lists each creature's station
/// contribution (Stoic Star-Captain's +2 applies to every creature P0 controls,
/// and a negative result places no counters), aligned with the eligible list;
/// CR 733.2a: one answer may propose every eligible creature.
#[test]
fn station_prompt_lists_each_creatures_adjusted_contribution() {
    let Board {
        mut runner,
        elevator,
        bears,
        captain,
        husk,
    } = board(true);
    let husk = husk.expect("the board has the husk");

    let WaitingFor::StationTarget {
        player,
        spacecraft_id,
        eligible_creatures,
        contributions,
        max_selected,
    } = open_prompt(&mut runner, elevator)
    else {
        unreachable!("open_prompt asserts the station prompt");
    };
    assert_eq!((player, spacecraft_id), (P0, elevator));
    for creature in [bears, captain, husk] {
        assert!(
            eligible_creatures.contains(&creature),
            "{creature:?} listed"
        );
    }
    assert!(
        !eligible_creatures.contains(&elevator),
        "the Spacecraft can't tap itself to station"
    );
    assert_eq!(contributions.len(), eligible_creatures.len());
    let by_creature: HashMap<ObjectId, i32> = eligible_creatures
        .iter()
        .copied()
        .zip(contributions.iter().copied())
        .collect();
    assert_eq!(
        by_creature,
        HashMap::from([(bears, 4), (captain, 4), (husk, 0)])
    );
    assert_eq!(max_selected, 3);
}

/// CR 702.184a: one pick taps that creature and puts one station ability on the
/// stack; CR 117.3c: the activator receives priority afterward. When both
/// players pass, it resolves (CR 117.3b: the active player then has priority)
/// and places counters equal to the creature's adjusted power.
#[test]
fn single_station_pick_activates_once_and_keeps_priority() {
    let Board {
        mut runner,
        elevator,
        bears,
        ..
    } = board(false);
    open_prompt(&mut runner, elevator);

    let announce = runner
        .act(station(elevator, vec![bears]))
        .expect("tap Grizzly Bears to station");
    assert!(runner.state().objects[&bears].tapped, "tapped as the cost");
    assert_eq!(runner.state().stack.len(), 1);
    assert!(matches!(
        &runner.state().stack[0].kind,
        StackEntryKind::KeywordAction {
            action: KeywordAction::Station { paid_creature_id, .. }
        } if *paid_creature_id == bears
    ));
    assert_eq!(
        runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    // CR 733.2a: a single pick proposes nothing further, so no queue exists.
    assert!(runner.state().station_queue.is_none());
    assert_eq!(
        runner.state().objects[&elevator]
            .counters(Reader::Outside)
            .get(&charge())
            .copied()
            .unwrap_or(0),
        0,
        "no counters before the ability resolves"
    );

    let p0_pass = runner.act(GameAction::PassPriority).expect("P0 passes");
    let p1_pass = runner.act(GameAction::PassPriority).expect("P1 passes");
    assert!(runner.state().stack.is_empty());
    assert_eq!(
        runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    assert_eq!(
        runner.state().objects[&elevator].counters(Reader::Outside)[&charge()],
        4
    );
    assert!(runner.state().station_queue.is_none());
    let stationed = [announce, p0_pass, p1_pass]
        .iter()
        .flat_map(|result| result.events.iter())
        .filter(|event| matches!(event, GameEvent::Stationed { .. }))
        .count();
    assert_eq!(stationed, 1, "one activation, one resolution");
}

/// CR 702.184a: each activation taps a different eligible creature, so a list
/// naming a creature twice or naming an ineligible object is refused, as are an
/// empty answer at the prompt and a creature named from the Priority window,
/// each with nothing changed and no queue installed.
#[test]
fn station_refuses_lists_it_does_not_accept() {
    let Board {
        mut runner,
        elevator,
        bears,
        captain,
        ..
    } = board(false);
    let prompt = open_prompt(&mut runner, elevator);
    let untouched = |runner: &GameRunner, label: &str| {
        assert_eq!(runner.state().waiting_for, prompt, "{label}");
        assert!(runner.state().stack.is_empty(), "{label}");
        assert!(!runner.state().objects[&bears].tapped, "{label}");
        assert!(!runner.state().objects[&captain].tapped, "{label}");
        assert!(runner.state().station_queue.is_none(), "{label}");
    };

    // (a) A creature listed twice, and an object that is not an eligible payer.
    let error = runner
        .act(station(elevator, vec![bears, bears]))
        .expect_err("a creature can pay only one activation");
    assert!(matches!(error, EngineError::InvalidAction(_)), "{error:?}");
    untouched(&runner, "a creature listed twice");
    let error = runner
        .act(station(elevator, vec![bears, elevator]))
        .expect_err("the Spacecraft can't tap itself to station");
    assert!(matches!(error, EngineError::InvalidAction(_)), "{error:?}");
    untouched(&runner, "an ineligible entry");

    // (b) An empty answer at the prompt.
    let error = runner
        .act(station(elevator, vec![]))
        .expect_err("an answer names a creature");
    assert!(
        matches!(error, EngineError::ActionNotAllowed(_)),
        "{error:?}"
    );
    untouched(&runner, "no creature");

    // The prompt still takes a one-creature answer.
    runner
        .act(station(elevator, vec![bears]))
        .expect("one creature is accepted");
    assert!(runner.state().objects[&bears].tapped);
    assert_eq!(runner.state().stack.len(), 1);

    // (c) Naming a creature from the Priority window does not skip the prompt.
    let Board {
        mut runner,
        elevator,
        bears,
        ..
    } = board(false);
    let error = runner
        .act(station(elevator, vec![bears]))
        .expect_err("the prompt chooses the creature");
    assert!(
        matches!(error, EngineError::ActionNotAllowed(_)),
        "{error:?}"
    );
    assert_eq!(
        runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    assert!(!runner.state().objects[&bears].tapped);
    open_prompt(&mut runner, elevator);
}
