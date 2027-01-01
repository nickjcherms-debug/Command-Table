//! The Station queue (CR 733.2a): one Station answer that lists several
//! creatures activates the first (CR 702.184a) and proposes the rest as a
//! shortcut, one activation per sorcery-timed window (CR 307.5). The queue is
//! public engine state (`GameState::station_queue`). This suite covers its
//! install, manual follow-through, completion, every retirement, and the
//! owner's withdrawal (`GameAction::CancelStationQueue`). Nothing drives the
//! queue yet, so every step here is submitted by hand.
//!
//! Cards, verbatim:
//! - The Eternity Elevator: "{T}: Add {C}{C}{C}. / Station (Tap another creature
//!   you control: Put charge counters equal to its power on this Spacecraft.
//!   Station only as a sorcery.) / 20+ / {T}: Add X mana of any one color, where
//!   X is the number of charge counters on The Eternity Elevator."
//! - Kavaron, Memorial World: "This land enters tapped. / {T}: Add {R}. / Station
//!   (Tap another creature you control: Put charge counters equal to its power on
//!   this Planet. Station only as a sorcery.) / 12+ / {1}{R}, {T}, Sacrifice a
//!   land: Create a 2/2 colorless Robot artifact creature token, then creatures
//!   you control get +1/+0 and gain haste until end of turn."
//! - Monoist Gravliner: "Whenever a creature stations this Spacecraft, that
//!   creature perpetually gains deathtouch and lifelink. / Station / 6+ | Flying,
//!   Deathtouch, Lifelink"
//! - Captain America, Living Legend: "Whenever a creature you control becomes
//!   tapped during your turn, if it's the first time that creature has become
//!   tapped this turn, untap it."
//! - Stoic Star-Captain (2/3): "Each creature you control crews Vehicles and
//!   stations permanents as though its power were 2 greater.\nExhaust — {1}{W}:
//!   Seek a Spacecraft card."
//! - Grizzly Bears: a vanilla 2/2.
//! - Lightning Bolt: "Lightning Bolt deals 3 damage to any target."
//!
//! With Stoic Star-Captain on the battlefield every creature P0 controls
//! stations for 4 (CR 702.184c).

use std::collections::VecDeque;

use engine::database::card_db::CardDatabase;
use engine::game::engine::{apply, select_priority_passing_mode, EngineError};
use engine::game::game_object::ObjectIncarnationRefExt;
use engine::game::layers::evaluate_layers;
use engine::game::object_reads::Reader;
use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::game::scenario_db::GameScenarioDbExt;
use engine::game::turn_control::authorized_submitter_for_player;
use engine::types::ability::KeywordAction;
use engine::types::actions::GameAction;
use engine::types::counter::CounterType;
use engine::types::events::GameEvent;
use engine::types::format::FormatConfig;
use engine::types::game_state::{
    AutoPassRequest, CastPaymentMode, FirstPass, GameState, PriorityPassingMode, StackEntryKind,
    StationQueue, TurnBoundary, WaitingFor,
};
use engine::types::identifiers::{ObjectId, ObjectIncarnationRef};
use engine::types::keywords::Keyword;
use engine::types::mana::ManaColor;
use engine::types::phase::{Phase, PhaseStop, PhaseStopScope};
use engine::types::zones::Zone;
use engine::types::PlayerId;

const P2: PlayerId = PlayerId(2);

fn db() -> &'static CardDatabase {
    crate::support::shared_card_db().expect("integration card fixture")
}

fn charge() -> CounterType {
    CounterType::Generic("charge".to_string())
}

struct Board {
    runner: GameRunner,
    spacecraft: ObjectId,
    bears_a: ObjectId,
    bears_b: ObjectId,
    captain: ObjectId,
}

/// P0's precombat main phase with the named Station permanent, two Grizzly
/// Bears and Stoic Star-Captain; `prepare` adds anything else before the build
/// and returns whatever the test needs from it.
fn board_in<T>(
    mut scenario: GameScenario,
    spacecraft: &str,
    prepare: impl FnOnce(&mut GameScenario) -> T,
) -> (Board, T) {
    scenario.at_phase(Phase::PreCombatMain);
    let spacecraft = scenario.add_real_card(P0, spacecraft, Zone::Battlefield, db());
    let bears_a = scenario.add_real_card(P0, "Grizzly Bears", Zone::Battlefield, db());
    let bears_b = scenario.add_real_card(P0, "Grizzly Bears", Zone::Battlefield, db());
    let captain = scenario.add_real_card(P0, "Stoic Star-Captain", Zone::Battlefield, db());
    let extra = prepare(&mut scenario);
    let mut runner = scenario.build();
    // scenario.build() does not evaluate layers, and Stoic Star-Captain's +2 is a layer-6 grant.
    runner.state_mut().layers_dirty.mark_full();
    evaluate_layers(runner.state_mut());
    let board = Board {
        runner,
        spacecraft,
        bears_a,
        bears_b,
        captain,
    };
    (board, extra)
}

fn board_with<T>(spacecraft: &str, prepare: impl FnOnce(&mut GameScenario) -> T) -> (Board, T) {
    board_in(GameScenario::new(), spacecraft, prepare)
}

fn elevator_board() -> Board {
    board_with("The Eternity Elevator", |_| ()).0
}

fn station(spacecraft_id: ObjectId, creature_ids: Vec<ObjectId>) -> GameAction {
    GameAction::ActivateStation {
        spacecraft_id,
        creature_ids,
    }
}

fn queue(runner: &GameRunner) -> Option<&StationQueue> {
    runner.state().station_queue.as_deref()
}

fn pin(runner: &GameRunner, id: ObjectId) -> ObjectIncarnationRef {
    ObjectIncarnationRef::from_object(&runner.state().objects[&id])
}

fn counters(runner: &GameRunner, id: ObjectId) -> u32 {
    runner.state().objects[&id]
        .counters(Reader::Outside)
        .get(&charge())
        .copied()
        .unwrap_or(0)
}

fn count_stationed(events: &[GameEvent]) -> usize {
    events
        .iter()
        .filter(|event| matches!(event, GameEvent::Stationed { .. }))
        .count()
}

fn open_prompt(runner: &mut GameRunner, spacecraft: ObjectId) -> WaitingFor {
    runner
        .act(station(spacecraft, vec![]))
        .expect("CR 702.184a: Station is activatable as a sorcery");
    let prompt = runner.state().waiting_for.clone();
    assert!(
        matches!(prompt, WaitingFor::StationTarget { spacecraft_id, .. } if spacecraft_id == spacecraft),
        "expected the station prompt, got {prompt:?}"
    );
    prompt
}

fn max_selected(prompt: &WaitingFor) -> u32 {
    match prompt {
        WaitingFor::StationTarget { max_selected, .. } => *max_selected,
        other => panic!("expected the station prompt, got {other:?}"),
    }
}

/// Opens the prompt and answers it with `[bears_a, captain]`: Grizzly Bears is
/// tapped now and Stoic Star-Captain is queued. Returns the Stationed count.
fn install(board: &mut Board) -> usize {
    open_prompt(&mut board.runner, board.spacecraft);
    let result = board
        .runner
        .act(station(
            board.spacecraft,
            vec![board.bears_a, board.captain],
        ))
        .expect("CR 733.2a: one answer may propose several creatures");
    count_stationed(&result.events)
}

/// Both players pass, so the in-flight activation resolves and P0 (the active
/// player) receives priority in the same main phase with an empty stack.
fn resolve_in_flight(runner: &mut GameRunner) -> usize {
    let p0 = runner.act(GameAction::PassPriority).expect("P0 passes");
    let p1 = runner.act(GameAction::PassPriority).expect("P1 passes");
    assert!(runner.state().stack.is_empty(), "the activation resolved");
    assert_eq!(
        runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    count_stationed(&p0.events) + count_stationed(&p1.events)
}

/// Installs and resolves the first activation on `board`: the queue proposes
/// Stoic Star-Captain next, at P0's empty-stack main-phase window.
fn reach_the_activation_point(board: &mut Board) {
    install(board);
    resolve_in_flight(&mut board.runner);
    let queued = queue(&board.runner).expect("the queue survives its own resolution");
    assert_eq!(
        queued.remaining,
        VecDeque::from([pin(&board.runner, board.captain)])
    );
}

fn at_the_activation_point() -> Board {
    let mut board = elevator_board();
    reach_the_activation_point(&mut board);
    board
}

/// CR 702.184a + CR 733.2a: the prompt offers every eligible creature; a list
/// of two announces the first (tapped now, one ability on the stack) and
/// queues the second, pinned, with the announced entry in flight.
#[test]
fn multi_pick_announces_first_and_queues_the_rest() {
    let mut board = elevator_board();
    let prompt = open_prompt(&mut board.runner, board.spacecraft);
    assert_eq!(max_selected(&prompt), 3, "one answer may list every payer");

    board
        .runner
        .act(station(
            board.spacecraft,
            vec![board.bears_a, board.captain],
        ))
        .expect("CR 733.2a: one answer may propose several creatures");
    let state = board.runner.state();
    assert!(state.objects[&board.bears_a].tapped, "the first pays now");
    assert!(!state.objects[&board.captain].tapped, "the rest wait");
    assert_eq!(state.stack.len(), 1);
    assert!(matches!(
        &state.stack[0].kind,
        StackEntryKind::KeywordAction {
            action: KeywordAction::Station { paid_creature_id, .. }
        } if *paid_creature_id == board.bears_a
    ));
    assert_eq!(state.waiting_for, WaitingFor::Priority { player: P0 });
    assert_eq!(
        queue(&board.runner),
        Some(&StationQueue {
            owner: P0,
            spacecraft: pin(&board.runner, board.spacecraft),
            remaining: VecDeque::from([pin(&board.runner, board.captain)]),
            in_flight: state.stack[0].id,
        })
    );
}

/// With a single other creature the prompt offers a single pick.
#[test]
fn a_lone_payer_offers_a_single_pick() {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let elevator = scenario.add_real_card(P0, "The Eternity Elevator", Zone::Battlefield, db());
    scenario.add_real_card(P0, "Grizzly Bears", Zone::Battlefield, db());
    let mut runner = scenario.build();
    let prompt = open_prompt(&mut runner, elevator);
    assert_eq!(max_selected(&prompt), 1);
}

/// CR 117.3b + CR 117.3c + CR 733.2a: the owner follows the queue by hand. The
/// queue waits through both passes, survives the owner reopening its own
/// Station permanent, advances when the owner picks the proposed creature, and
/// ends once its last activation resolves (the ending point).
#[test]
fn owner_follows_the_queue_by_hand_and_it_completes() {
    let mut board = elevator_board();
    let (spacecraft, captain) = (board.spacecraft, board.captain);
    let mut stationed = install(&mut board);

    let p0 = board
        .runner
        .act(GameAction::PassPriority)
        .expect("P0 passes");
    stationed += count_stationed(&p0.events);
    assert!(
        queue(&board.runner).is_some(),
        "waiting while P1 holds priority"
    );
    let p1 = board
        .runner
        .act(GameAction::PassPriority)
        .expect("P1 passes");
    stationed += count_stationed(&p1.events);
    assert!(board.runner.state().stack.is_empty());
    assert_eq!(counters(&board.runner, spacecraft), 4);
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    let queued = queue(&board.runner)
        .expect("the proposal continues")
        .clone();
    assert_eq!(
        queued.remaining,
        VecDeque::from([pin(&board.runner, captain)])
    );
    assert!(board
        .runner
        .state()
        .stack
        .iter()
        .all(|entry| entry.id != queued.in_flight));

    open_prompt(&mut board.runner, spacecraft);
    assert_eq!(
        queue(&board.runner),
        Some(&queued),
        "opening the queue's own Station permanent is the proposed choice"
    );

    let next = board
        .runner
        .act(station(spacecraft, vec![captain]))
        .expect("the proposed creature");
    stationed += count_stationed(&next.events);
    assert!(board.runner.state().objects[&captain].tapped);
    let advanced = queue(&board.runner).expect("still in flight").clone();
    assert!(advanced.remaining.is_empty(), "the queue advanced");
    assert_eq!(advanced.in_flight, board.runner.state().stack[0].id);

    stationed += resolve_in_flight(&mut board.runner);
    assert_eq!(counters(&board.runner, spacecraft), 8);
    assert!(
        queue(&board.runner).is_none(),
        "CR 733.2a: the ending point was reached"
    );
    assert_eq!(stationed, 2, "two activations, two resolutions");
}

/// CR 733.2b: passing at the window where the proposal activates the next
/// creature is a different choice; the queue ends.
#[test]
fn owner_passing_at_the_activation_point_ends_the_queue() {
    let mut board = at_the_activation_point();
    assert!(queue(&board.runner).is_some());
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    assert!(board.runner.state().stack.is_empty());
    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P0 passes instead");
    assert!(queue(&board.runner).is_none());
}

/// A team format keeps single picks (shared team turns: the rule number needs
/// manual verification; precedent `precast_copy_shortcut`). The refused list
/// leaves nothing changed and installs no queue.
#[test]
fn shared_team_turns_keep_single_station_picks() {
    let mut scenario = GameScenario::new_with_format(FormatConfig::two_headed_giant(), 4, 42);
    scenario.at_phase(Phase::PreCombatMain);
    let elevator = scenario.add_real_card(P0, "The Eternity Elevator", Zone::Battlefield, db());
    let a = scenario.add_real_card(P0, "Grizzly Bears", Zone::Battlefield, db());
    let b = scenario.add_real_card(P0, "Grizzly Bears", Zone::Battlefield, db());
    let mut runner = scenario.build();

    let prompt = open_prompt(&mut runner, elevator);
    assert_eq!(max_selected(&prompt), 1);
    let error = runner
        .act(station(elevator, vec![a, b]))
        .expect_err("a team turn takes one creature per answer");
    assert!(
        matches!(error, EngineError::ActionNotAllowed(_)),
        "{error:?}"
    );
    assert_eq!(runner.state().waiting_for, prompt);
    assert!(runner.state().stack.is_empty());
    assert!(!runner.state().objects[&a].tapped);
    assert!(!runner.state().objects[&b].tapped);
    assert!(runner.state().station_queue.is_none());

    runner
        .act(station(elevator, vec![a]))
        .expect("one creature is accepted");
    assert!(runner.state().objects[&a].tapped);
    assert!(runner.state().station_queue.is_none());
}

/// CR 733.2b + CR 733.2c: a preference write does not end the queue; a land
/// play at the proposal's window is a different choice and ends it.
#[test]
fn a_different_priority_action_ends_the_queue() {
    let (mut board, forest) = board_with("The Eternity Elevator", |scenario| {
        scenario.add_land_to_hand(P0, "Forest").id()
    });
    reach_the_activation_point(&mut board);
    board
        .runner
        .act(GameAction::SetPhaseStops { stops: vec![] })
        .expect("a preference write");
    assert!(
        queue(&board.runner).is_some(),
        "a submitter-scoped preference is not a game choice"
    );
    let card_id = board.runner.state().objects[&forest].card_id;
    board
        .runner
        .act(GameAction::PlayLand {
            object_id: forest,
            card_id,
        })
        .expect("P0 plays a land");
    assert_eq!(
        board.runner.state().objects[&forest].zone,
        Zone::Battlefield
    );
    assert!(queue(&board.runner).is_none());
}

/// CR 733.2b: an opponent's response while the queued activation is on the
/// stack is a different choice for that player; the queue ends.
#[test]
fn an_opponent_response_ends_the_queue() {
    let (mut board, bolt) = board_with("The Eternity Elevator", |scenario| {
        scenario.add_basic_land(P1, ManaColor::Red);
        scenario.add_bolt_to_hand(P1)
    });
    install(&mut board);
    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P0 passes");
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );
    assert!(queue(&board.runner).is_some(), "P0's pass keeps the queue");

    let card_id = board.runner.state().objects[&bolt].card_id;
    board
        .runner
        .act(GameAction::CastSpell {
            object_id: bolt,
            card_id,
            targets: vec![],
            payment_mode: CastPaymentMode::Auto,
        })
        .expect("P1 casts Lightning Bolt");
    assert!(queue(&board.runner).is_none());
}

/// CR 733.2b: the owner opening a different Station permanent at the proposal's
/// window is a different choice; the queue ends.
#[test]
fn opening_another_station_permanent_ends_the_queue() {
    let (mut board, kavaron) = board_with("The Eternity Elevator", |scenario| {
        scenario.add_real_card(P0, "Kavaron, Memorial World", Zone::Battlefield, db())
    });
    reach_the_activation_point(&mut board);
    assert!(queue(&board.runner).is_some());
    open_prompt(&mut board.runner, kavaron);
    assert!(queue(&board.runner).is_none());
}

/// CR 733.2b: at the queue's own picker, a single pick other than the proposed
/// creature is a different choice: it is announced alone and the queue ends.
#[test]
fn a_different_single_pick_clears_the_queue() {
    let mut board = at_the_activation_point();
    open_prompt(&mut board.runner, board.spacecraft);
    assert!(queue(&board.runner).is_some(), "the picker keeps the queue");
    board
        .runner
        .act(station(board.spacecraft, vec![board.bears_b]))
        .expect("a different creature");
    assert!(board.runner.state().objects[&board.bears_b].tapped);
    assert!(!board.runner.state().objects[&board.captain].tapped);
    assert_eq!(board.runner.state().stack.len(), 1);
    assert!(queue(&board.runner).is_none());
}

/// CR 733.2b: backing out of the queue's own picker ends the proposal.
#[test]
fn cancelling_the_picker_clears_the_queue() {
    let mut board = at_the_activation_point();
    open_prompt(&mut board.runner, board.spacecraft);
    assert!(queue(&board.runner).is_some(), "the picker keeps the queue");
    board
        .runner
        .act(GameAction::CancelCast)
        .expect("back out of the picker");
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    assert!(queue(&board.runner).is_none());
}

/// CR 733.2a: a fresh list at the picker replaces the live proposal.
#[test]
fn a_new_multi_pick_replaces_the_queue() {
    let mut board = at_the_activation_point();
    open_prompt(&mut board.runner, board.spacecraft);
    board
        .runner
        .act(station(
            board.spacecraft,
            vec![board.captain, board.bears_b],
        ))
        .expect("a fresh proposal");
    let replaced = queue(&board.runner).expect("a new queue").clone();
    assert!(board.runner.state().objects[&board.captain].tapped);
    assert_eq!(
        replaced.remaining,
        VecDeque::from([pin(&board.runner, board.bears_b)])
    );
    assert_eq!(replaced.in_flight, board.runner.state().stack[0].id);
}

/// CR 733.2a: a shortcut can't include conditional actions. Monoist Gravliner's
/// Stationed trigger goes on the stack when the queued activation resolves;
/// the queue ends even though an auto-pass loop resolves that trigger inside
/// the same action boundary and leaves P0 at the next activation's window.
#[test]
fn a_trigger_resolved_inside_one_boundary_still_ends_the_queue() {
    let (mut board, ()) = board_with("Monoist Gravliner", |_| ());
    select_priority_passing_mode(board.runner.state_mut(), P1, PriorityPassingMode::AutoPass)
        .expect("P1 auto-passes");
    install(&mut board);
    assert!(queue(&board.runner).is_some());
    board
        .runner
        .act(GameAction::SetAutoPass {
            mode: AutoPassRequest::UntilStackEmpty,
        })
        .expect("P0 passes until the stack is empty");

    // Reach guard: the loop stopped at the window the queue would activate at.
    let state = board.runner.state();
    assert_eq!(state.phase, Phase::PreCombatMain);
    assert_eq!(state.waiting_for, WaitingFor::Priority { player: P0 });
    assert!(state.stack.is_empty());
    assert!(
        state.objects[&board.bears_a].has_keyword(&Keyword::Deathtouch),
        "the Stationed trigger resolved"
    );
    assert_eq!(counters(&board.runner, board.spacecraft), 4);
    assert!(queue(&board.runner).is_none());
}

/// CR 733.2a: Captain America's tap trigger goes on the stack above the queued
/// activation as soon as the first creature is tapped; the queue ends.
#[test]
fn a_tap_trigger_above_the_activation_ends_the_queue() {
    let (mut board, ()) = board_with("The Eternity Elevator", |scenario| {
        scenario.add_real_card(
            P0,
            "Captain America, Living Legend",
            Zone::Battlefield,
            db(),
        );
    });
    install(&mut board);
    assert_eq!(
        board.runner.state().stack.len(),
        2,
        "the tap trigger is above the Station activation"
    );
    assert!(queue(&board.runner).is_none());
}

/// CR 307.5 + CR 733.2a: a new step ends the queue. P0 auto-passes to its
/// postcombat main phase, where a Station activation is legal again; the queue
/// did not cross the step boundaries.
#[test]
fn a_new_step_ends_the_queue() {
    let mut board = elevator_board();
    select_priority_passing_mode(board.runner.state_mut(), P1, PriorityPassingMode::AutoPass)
        .expect("P1 auto-passes");
    board
        .runner
        .act(GameAction::SetPhaseStops {
            stops: vec![PhaseStop {
                phase: Phase::PostCombatMain,
                scope: PhaseStopScope::AllTurns,
            }],
        })
        .expect("P0 stops at its postcombat main phase");
    install(&mut board);
    assert!(queue(&board.runner).is_some());
    board
        .runner
        .act(GameAction::SetAutoPass {
            mode: AutoPassRequest::UntilTurnBoundary {
                until: TurnBoundary::EndOfCurrentTurn,
                first_pass: FirstPass::Unconditional,
            },
        })
        .expect("P0 auto-passes");
    for _ in 0..4 {
        let state = board.runner.state();
        if state.phase == Phase::PostCombatMain {
            break;
        }
        // No intermediate boundary may finish at a priority window, where the
        // boundary-finish settle (not the step start) would end the queue.
        assert!(
            matches!(state.waiting_for, WaitingFor::DeclareAttackers { .. }),
            "unexpected stop at {:?} in {:?}",
            state.waiting_for,
            state.phase
        );
        board
            .runner
            .act(GameAction::DeclareAttackers {
                attacks: vec![],
                bands: vec![],
            })
            .expect("no attackers");
    }

    // Reach guard: P0 holds priority at an empty-stack main-phase window.
    let state = board.runner.state();
    assert_eq!(state.phase, Phase::PostCombatMain);
    assert_eq!(state.waiting_for, WaitingFor::Priority { player: P0 });
    assert!(state.stack.is_empty());
    assert_eq!(counters(&board.runner, board.spacecraft), 4);
    assert!(queue(&board.runner).is_none());
    open_prompt(&mut board.runner, board.spacecraft);
}

/// CR 733.1a + CR 733.2a: the owner withdraws its queue from any state; an
/// opponent can't; with no queue the withdrawal changes nothing; and it works
/// from the open picker, which stays open.
#[test]
fn the_owner_stops_the_queue_from_any_state() {
    let mut board = elevator_board();
    install(&mut board);
    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P0 passes");
    let holding = board.runner.state().waiting_for.clone();
    assert_eq!(holding, WaitingFor::Priority { player: P1 });

    // (b) An opponent can't stop P0's queue.
    let live = queue(&board.runner).cloned();
    let error = apply(board.runner.state_mut(), P1, GameAction::CancelStationQueue)
        .expect_err("only the owner stops its queue");
    assert!(
        matches!(error, EngineError::ActionNotAllowed(_)),
        "{error:?}"
    );
    assert!(live.is_some());
    assert_eq!(queue(&board.runner).cloned(), live);

    // (a) The owner stops it while the opponent holds priority.
    let stopped = apply(board.runner.state_mut(), P0, GameAction::CancelStationQueue)
        .expect("the owner stops its queue");
    assert!(queue(&board.runner).is_none());
    assert_eq!(board.runner.state().waiting_for, holding);
    assert!(stopped.events.is_empty());

    // (c) With no queue there is nothing to stop.
    let stack_before = board.runner.state().stack.clone();
    apply(board.runner.state_mut(), P0, GameAction::CancelStationQueue)
        .expect("stopping nothing is harmless");
    assert!(queue(&board.runner).is_none());
    assert_eq!(board.runner.state().waiting_for, holding);
    assert_eq!(board.runner.state().stack, stack_before);

    // (d) From the open picker of a second queue.
    let mut board = at_the_activation_point();
    let picker = open_prompt(&mut board.runner, board.spacecraft);
    assert!(queue(&board.runner).is_some());
    apply(board.runner.state_mut(), P0, GameAction::CancelStationQueue)
        .expect("the owner stops its queue at the picker");
    assert!(queue(&board.runner).is_none());
    assert_eq!(board.runner.state().waiting_for, picker);
}

/// A player controlling the owner (the rule number needs manual verification)
/// submits the owner's decisions, so it may stop the owner's queue.
#[test]
fn a_controlling_player_can_stop_the_controlled_queue() {
    let mut board = elevator_board();
    install(&mut board);
    board.runner.state_mut().turn_decision_controller = Some(P1);
    assert_eq!(
        authorized_submitter_for_player(board.runner.state(), P0),
        P1
    );
    assert!(queue(&board.runner).is_some());
    apply(board.runner.state_mut(), P1, GameAction::CancelStationQueue)
        .expect("the controller stops the controlled seat's queue");
    assert!(queue(&board.runner).is_none());
}

/// The queue is on the wire only while it exists, round-trips, and is part of
/// `GameState` equality; `CancelStationQueue` is a bare tagged variant.
#[test]
fn station_queue_wire_shape() {
    let mut board = elevator_board();
    let before = serde_json::to_value(board.runner.state()).unwrap();
    assert!(before.get("station_queue").is_none());

    install(&mut board);
    let after = serde_json::to_value(board.runner.state()).unwrap();
    assert!(after.get("station_queue").is_some());
    let restored: GameState = serde_json::from_value(after).unwrap();
    assert_eq!(restored.station_queue, board.runner.state().station_queue);
    assert!(restored.station_queue.is_some());

    let mut without = board.runner.state().clone();
    without.station_queue = None;
    assert!(without != *board.runner.state(), "equality sees the queue");

    let action = serde_json::to_value(GameAction::CancelStationQueue).unwrap();
    assert_eq!(action, serde_json::json!({ "type": "CancelStationQueue" }));
    assert_eq!(
        serde_json::from_value::<GameAction>(action).unwrap(),
        GameAction::CancelStationQueue
    );
}

/// A cast that ingress treated as a different choice, then reversed, restores
/// the queue with the rest of the pre-cast state.
#[test]
fn a_reversed_cast_restores_the_queue() {
    let (mut board, bolt) = board_with("The Eternity Elevator", |scenario| {
        scenario.add_basic_land(P0, ManaColor::Red);
        scenario.add_bolt_to_hand(P0)
    });
    reach_the_activation_point(&mut board);
    let before = queue(&board.runner).cloned();
    assert!(before.is_some());

    let card_id = board.runner.state().objects[&bolt].card_id;
    board
        .runner
        .act(GameAction::CastSpell {
            object_id: bolt,
            card_id,
            targets: vec![],
            payment_mode: CastPaymentMode::Auto,
        })
        .expect("P0 begins casting Lightning Bolt");
    assert!(
        matches!(
            board.runner.state().waiting_for,
            WaitingFor::TargetSelection { .. }
        ),
        "the cast is in progress: {:?}",
        board.runner.state().waiting_for
    );
    assert!(queue(&board.runner).is_none(), "ingress retired the queue");

    board
        .runner
        .act(GameAction::CancelCast)
        .expect("P0 backs out of the cast");
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    assert_eq!(queue(&board.runner).cloned(), before);
}

/// An eliminated owner loses its queue; another player's elimination keeps it.
#[test]
fn an_eliminated_owner_loses_the_queue() {
    let (mut board, ()) = board_in(
        GameScenario::new_with_format(FormatConfig::free_for_all(), 3, 42),
        "The Eternity Elevator",
        |_| (),
    );
    install(&mut board);
    assert!(queue(&board.runner).is_some());

    apply(
        board.runner.state_mut(),
        P2,
        GameAction::Concede { player_id: P2 },
    )
    .expect("P2 concedes");
    assert!(
        queue(&board.runner).is_some(),
        "another player's elimination keeps the queue"
    );

    apply(
        board.runner.state_mut(),
        P0,
        GameAction::Concede { player_id: P0 },
    )
    .expect("P0 concedes");
    assert!(queue(&board.runner).is_none());
    assert!(!matches!(
        board.runner.state().waiting_for,
        WaitingFor::GameOver { .. }
    ));
}
