//! The Station queue (CR 733.2a): one Station answer that lists several
//! creatures activates the first (CR 702.184a) and proposes the rest as a
//! shortcut, one activation per sorcery-timed window (CR 307.5). The queue is
//! public engine state (`GameState::station_queue`). This suite covers its
//! install, the drive, completion, every retirement, and the owner's
//! withdrawal (`GameAction::CancelStationQueue`). After the outermost boundary
//! of each submitted action the engine drives the queue (CR 733.2c): it passes
//! for the owner while the in-flight activation waits, and takes the next
//! proposed activation once it resolved; every other player still gets real
//! priority.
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
//! - Captain America, Living Legend: "Whenever a creature you control becomes
//!   tapped during your turn, if it's the first time that creature has become
//!   tapped this turn, untap it."
//! - Stoic Star-Captain (2/3): "Each creature you control crews Vehicles and
//!   stations permanents as though its power were 2 greater.\nExhaust — {1}{W}:
//!   Seek a Spacecraft card."
//! - Sledge-Class Seedship: "Station (Tap another creature you control: Put
//!   charge counters equal to its power on this Spacecraft. Station only as a
//!   sorcery. It's an artifact creature at 7+.) / 7+ / Flying / Whenever this
//!   Spacecraft attacks, you may put a creature card from your hand onto the
//!   battlefield."
//! - Monoist Gravliner: "Whenever a creature stations this Spacecraft, that
//!   creature perpetually gains deathtouch and lifelink. / Station / 6+ |
//!   Flying, Deathtouch, Lifelink"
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
use engine::types::actions::{GameAction, ResolveAllConsentDecision, ResolveAllScope};
use engine::types::card_type::CoreType;
use engine::types::counter::CounterType;
use engine::types::events::GameEvent;
use engine::types::format::FormatConfig;
use engine::types::game_state::{
    ActionResult, CastPaymentMode, GameState, LoopDetectionMode, PriorityPassingMode,
    StackEntryKind, StationQueue, WaitingFor,
};
use engine::types::identifiers::{ObjectId, ObjectIncarnationRef};
use engine::types::keywords::Keyword;
use engine::types::log::LogSegment;
use engine::types::mana::ManaColor;
use engine::types::phase::Phase;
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

/// Builds the queue's activation point on `board`: P0's empty-stack
/// main-phase window after the first activation (paid by Grizzly Bears)
/// resolved, with a queue proposing Stoic Star-Captain next.
///
/// This is exactly the state the queue's own flow produces after its first
/// resolution. In a live game the drive takes that window inside the same
/// boundary that reaches it, and the queue rests there only when no boundary
/// follows (a restored session), so the queue is set directly here.
/// `before_queue` runs after the two passes and before the queue is set, for
/// any passing-mode selection a row needs: made before the pick, a standing
/// pass would pass the single activation and the main phase away.
fn reach_the_activation_point_with(board: &mut Board, before_queue: impl FnOnce(&mut GameRunner)) {
    open_prompt(&mut board.runner, board.spacecraft);
    board
        .runner
        .act(station(board.spacecraft, vec![board.bears_a]))
        .expect("CR 702.184a: a single pick");
    // D-P2: a single pick installs no queue, and nothing passes for P0.
    let state = board.runner.state();
    assert_eq!(state.waiting_for, WaitingFor::Priority { player: P0 });
    assert!(state.station_queue.is_none());
    assert_eq!(state.stack.len(), 1);
    let in_flight = state.stack[0].id;
    resolve_in_flight(&mut board.runner);
    assert_eq!(counters(&board.runner, board.spacecraft), 4);
    before_queue(&mut board.runner);
    let queue = StationQueue {
        owner: P0,
        spacecraft: pin(&board.runner, board.spacecraft),
        remaining: VecDeque::from([pin(&board.runner, board.captain)]),
        in_flight,
    };
    board.runner.state_mut().station_queue = Some(Box::new(queue));
}

fn reach_the_activation_point(board: &mut Board) {
    reach_the_activation_point_with(board, |_| {});
}

fn at_the_activation_point() -> Board {
    let mut board = elevator_board();
    reach_the_activation_point(&mut board);
    board
}

fn is_tapped(runner: &GameRunner, id: ObjectId) -> bool {
    runner.state().objects[&id].tapped
}

/// The Station entry on the stack is paid by `creature`.
fn station_entry_paid_by(runner: &GameRunner, creature: ObjectId) -> bool {
    runner.state().stack.iter().any(|entry| {
        matches!(
            &entry.kind,
            StackEntryKind::KeywordAction {
                action: KeywordAction::Station { paid_creature_id, .. }
            } if *paid_creature_id == creature
        )
    })
}

fn stationed_log_lines(result: &ActionResult) -> usize {
    result
        .log_entries
        .iter()
        .filter(|entry| {
            entry.segments.iter().any(
                |segment| matches!(segment, LogSegment::Text(text) if text == " stationed by "),
            )
        })
        .count()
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
    // CR 117.3c + CR 733.2c: the drive passed for P0 so the activation can
    // resolve; P1 gets real priority.
    assert_eq!(state.waiting_for, WaitingFor::Priority { player: P1 });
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

/// CR 117.3b + CR 117.3c + CR 702.184a + CR 733.2c: a full queue against an
/// opponent who passes by hand. The drive passes for the owner after each of
/// its activations, and takes each next activation inside the opponent's pass
/// that resolved the previous one; the queue ends at its ending point.
#[test]
fn queue_runs_each_activation_after_manual_opponent_passes() {
    let mut board = elevator_board();
    let (spacecraft, bears_a, bears_b, captain) = (
        board.spacecraft,
        board.bears_a,
        board.bears_b,
        board.captain,
    );
    open_prompt(&mut board.runner, spacecraft);
    let answer = board
        .runner
        .act(station(spacecraft, vec![bears_a, captain, bears_b]))
        .expect("CR 733.2a: one answer may propose several creatures");
    let mut stationed = count_stationed(&answer.events);
    assert_eq!(stationed, 0, "nothing resolved yet");
    assert!(is_tapped(&board.runner, bears_a));
    assert_eq!(board.runner.state().stack.len(), 1);
    assert!(station_entry_paid_by(&board.runner, bears_a));
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 },
        "the drive passed for P0"
    );
    let queued = queue(&board.runner).expect("the rest are queued");
    assert_eq!(
        queued.remaining,
        VecDeque::from([pin(&board.runner, captain), pin(&board.runner, bears_b)])
    );
    assert_eq!(queued.in_flight, board.runner.state().stack[0].id);

    // P1's pass resolves the first activation; inside that same dispatch the
    // drive activates Stoic Star-Captain and passes for P0 again.
    let first = board
        .runner
        .act(GameAction::PassPriority)
        .expect("P1 passes");
    assert_eq!(count_stationed(&first.events), 1);
    stationed += count_stationed(&first.events);
    assert_eq!(counters(&board.runner, spacecraft), 4);
    assert!(
        is_tapped(&board.runner, captain),
        "the next activation fired"
    );
    assert_eq!(board.runner.state().stack.len(), 1);
    assert!(station_entry_paid_by(&board.runner, captain));
    let queued = queue(&board.runner).expect("the queue advanced");
    assert_eq!(
        queued.remaining,
        VecDeque::from([pin(&board.runner, bears_b)])
    );
    assert_eq!(queued.in_flight, board.runner.state().stack[0].id);
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );

    let second = board
        .runner
        .act(GameAction::PassPriority)
        .expect("P1 passes");
    stationed += count_stationed(&second.events);
    assert_eq!(counters(&board.runner, spacecraft), 8);
    assert!(is_tapped(&board.runner, bears_b));
    let queued = queue(&board.runner).expect("the last activation is in flight");
    assert!(queued.remaining.is_empty());
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );

    let third = board
        .runner
        .act(GameAction::PassPriority)
        .expect("P1 passes");
    stationed += count_stationed(&third.events);
    assert_eq!(counters(&board.runner, spacecraft), 12);
    assert!(board.runner.state().stack.is_empty());
    assert!(
        queue(&board.runner).is_none(),
        "CR 733.2a: the ending point was reached"
    );
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    assert_eq!(stationed, 3, "three activations, three resolutions");
}

/// CR 733.2c: against an auto-passing opponent the whole queue completes in
/// the one dispatch that answered the prompt. Every nested step is a full
/// boundary, and its events and log entries reach the outer result.
#[test]
fn queue_completes_in_one_dispatch_against_an_auto_passing_opponent() {
    let mut board = elevator_board();
    select_priority_passing_mode(board.runner.state_mut(), P1, PriorityPassingMode::AutoPass)
        .expect("P1 auto-passes");
    open_prompt(&mut board.runner, board.spacecraft);
    let r0 = board.runner.state().state_revision;
    let result = board
        .runner
        .act(station(
            board.spacecraft,
            vec![board.bears_a, board.captain, board.bears_b],
        ))
        .expect("CR 733.2a: one answer may propose several creatures");

    let state = board.runner.state();
    assert!(state.stack.is_empty());
    assert_eq!(counters(&board.runner, board.spacecraft), 12);
    for id in [board.bears_a, board.captain, board.bears_b] {
        assert!(is_tapped(&board.runner, id));
    }
    assert!(queue(&board.runner).is_none());
    assert_eq!(state.waiting_for, WaitingFor::Priority { player: P0 });
    assert_eq!(state.phase, Phase::PreCombatMain);
    assert_eq!(count_stationed(&result.events), 3);
    assert_eq!(result.waiting_for, WaitingFor::Priority { player: P0 });
    assert_eq!(stationed_log_lines(&result), 3);
    // One outer boundary and seven nested ones (three passes, two openings of
    // the prompt and two picks), each bumping the revision at least once.
    assert!(
        state.state_revision - r0 >= 8,
        "revision advanced by {}",
        state.state_revision - r0
    );
}

/// CR 722.4: Station can be activated whatever the charge counter count, so the
/// queue never stops at a threshold, and a threshold ability that appears
/// mid-queue changes nothing.
#[test]
fn queue_continues_past_a_threshold() {
    let (mut board, ()) = board_with("Sledge-Class Seedship", |_| ());
    select_priority_passing_mode(board.runner.state_mut(), P1, PriorityPassingMode::AutoPass)
        .expect("P1 auto-passes");
    open_prompt(&mut board.runner, board.spacecraft);
    let result = board
        .runner
        .act(station(
            board.spacecraft,
            vec![board.bears_a, board.captain, board.bears_b],
        ))
        .expect("CR 733.2a: one answer may propose several creatures");
    assert_eq!(counters(&board.runner, board.spacecraft), 12);
    for id in [board.bears_a, board.captain, board.bears_b] {
        assert!(is_tapped(&board.runner, id));
    }
    assert!(queue(&board.runner).is_none());
    let added: Vec<u32> = result
        .events
        .iter()
        .filter_map(|event| match event {
            GameEvent::Stationed { counters_added, .. } => Some(*counters_added),
            _ => None,
        })
        .collect();
    assert_eq!(added, vec![4, 4, 4]);
    // Reach guard: the 7+ line applied mid-queue (before the third activation).
    assert!(board.runner.state().objects[&board.spacecraft]
        .card_types
        .core_types
        .contains(&CoreType::Creature));
}

/// A8: the drive passes for a Full Control owner; nothing passes a Full Control
/// window once the queue has ended.
#[test]
fn a_full_control_owner_is_passed_by_its_queue() {
    let mut board = elevator_board();
    select_priority_passing_mode(
        board.runner.state_mut(),
        P0,
        PriorityPassingMode::FullControl,
    )
    .expect("P0 keeps full control");
    install(&mut board);
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );
    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P1 passes");
    assert!(is_tapped(&board.runner, board.captain));
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );
    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P1 passes");
    assert_eq!(counters(&board.runner, board.spacecraft), 8);
    assert!(queue(&board.runner).is_none());
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
}

/// CR 733.2a + CR 733.2c (A13): an owner with a standing Auto-pass completes
/// its queue; its Auto-pass does not pass the window where the next
/// activation is due.
#[test]
fn a_standing_auto_pass_owner_completes_its_queue() {
    let mut board = elevator_board();
    for player in [P0, P1] {
        select_priority_passing_mode(
            board.runner.state_mut(),
            player,
            PriorityPassingMode::AutoPass,
        )
        .expect("a standing Auto-pass");
    }
    open_prompt(&mut board.runner, board.spacecraft);
    let result = board
        .runner
        .act(station(
            board.spacecraft,
            vec![board.bears_a, board.captain, board.bears_b],
        ))
        .expect("CR 733.2a: one answer may propose several creatures");
    assert!(
        counters(&board.runner, board.spacecraft) >= 4,
        "the first activation resolved inside the dispatch"
    );
    assert_eq!(counters(&board.runner, board.spacecraft), 12);
    assert_eq!(count_stationed(&result.events), 3);
    assert!(queue(&board.runner).is_none());
}

/// The drive submits the owner's choices through the player authorized to
/// make them (controlling a player: the rule number needs manual
/// verification), while the owner stays the queue's seat. Both opponents get
/// real priority (CR 117.3d).
#[test]
fn a_controlled_owners_queue_is_driven_through_its_controller() {
    let (mut board, ()) = board_in(
        GameScenario::new_with_format(FormatConfig::free_for_all(), 3, 42),
        "The Eternity Elevator",
        |_| (),
    );
    board.runner.state_mut().turn_decision_controller = Some(P2);
    assert_eq!(
        authorized_submitter_for_player(board.runner.state(), P0),
        P2
    );
    // C4: the controlled seat cannot submit its own choice.
    let mut clone = board.runner.state().clone();
    let refused =
        apply(&mut clone, P0, GameAction::PassPriority).expect_err("P0's choices are P2's to make");
    assert!(matches!(refused, EngineError::WrongPlayer), "{refused:?}");

    install(&mut board);
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );
    assert_eq!(queue(&board.runner).map(|queued| queued.owner), Some(P0));

    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P1 passes");
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P2 }
    );
    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P2 passes");
    assert_eq!(counters(&board.runner, board.spacecraft), 4);
    assert!(
        is_tapped(&board.runner, board.captain),
        "the drive acted for P0 through P2"
    );
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );

    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P1 passes");
    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P2 passes");
    assert_eq!(counters(&board.runner, board.spacecraft), 8);
    assert!(queue(&board.runner).is_none());
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
}

/// At a resting activation point (the restored-session case) a preference
/// write is not automation-bearing, so nothing drives; the owner's own pick of
/// the proposed creature is, and the drive then passes for it.
#[test]
fn a_preference_write_leaves_the_queue_resting_and_the_owners_pick_continues_it() {
    let mut board = at_the_activation_point();
    let before = queue(&board.runner).cloned();
    board
        .runner
        .act(GameAction::SetPhaseStops { stops: vec![] })
        .expect("a preference write");
    assert!(!is_tapped(&board.runner, board.captain));
    assert_eq!(queue(&board.runner).cloned(), before);
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );

    open_prompt(&mut board.runner, board.spacecraft);
    assert!(matches!(
        board.runner.state().waiting_for,
        WaitingFor::StationTarget { player: P0, .. }
    ));
    assert!(queue(&board.runner).is_some());

    board
        .runner
        .act(station(board.spacecraft, vec![board.captain]))
        .expect("the proposed creature");
    assert!(is_tapped(&board.runner, board.captain));
    let advanced = queue(&board.runner).expect("the queue advanced");
    assert!(advanced.remaining.is_empty());
    assert_eq!(advanced.in_flight, board.runner.state().stack[0].id);
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );
}

/// CR 733.2c: Resolve All over the in-flight activation runs inside the grant;
/// the drive then takes the next activation once, after the grant's boundary.
#[test]
fn resolve_all_over_the_in_flight_activation_continues_the_queue() {
    let mut board = elevator_board();
    install(&mut board);
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );
    apply(
        board.runner.state_mut(),
        P1,
        GameAction::BeginResolveAll {
            max_resolutions: 0,
            scope: ResolveAllScope::Shared,
        },
    )
    .expect("P1 begins Resolve All");
    let epoch = match board.runner.state().waiting_for {
        WaitingFor::ResolveAllConsent { epoch, .. } => epoch,
        ref waiting_for => panic!("expected queued consent, got {waiting_for:?}"),
    };
    assert!(
        queue(&board.runner).is_some(),
        "a pass intent keeps the queue"
    );
    apply(
        board.runner.state_mut(),
        P0,
        GameAction::RespondResolveAllConsent {
            epoch,
            decision: ResolveAllConsentDecision::Grant,
        },
    )
    .expect("P0 grants");
    assert_eq!(
        counters(&board.runner, board.spacecraft),
        4,
        "the batch resolved the entry"
    );
    assert!(is_tapped(&board.runner, board.captain));
    let queued = queue(&board.runner).expect("the last activation is in flight");
    assert!(queued.remaining.is_empty());
    assert_eq!(queued.in_flight, board.runner.state().stack[0].id);
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );
    assert_eq!(board.runner.state().stack_resolution_session, None);
}

/// The same submitted actions produce the same driven state, and one dispatch's
/// depth guard does not leak into the next.
#[test]
fn a_driven_queue_replays_identically() {
    let run = || {
        let mut board = elevator_board();
        board.runner.state_mut().loop_detection = LoopDetectionMode::Interactive;
        select_priority_passing_mode(board.runner.state_mut(), P1, PriorityPassingMode::AutoPass)
            .expect("P1 auto-passes");
        open_prompt(&mut board.runner, board.spacecraft);
        board
            .runner
            .act(station(
                board.spacecraft,
                vec![board.bears_a, board.captain, board.bears_b],
            ))
            .expect("CR 733.2a: one answer may propose several creatures");
        board
    };
    let first = run();
    let second = run();
    assert_eq!(counters(&first.runner, first.spacecraft), 12);
    assert_eq!(counters(&second.runner, second.spacecraft), 12);
    assert!(first.runner.state() == second.runner.state());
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
    assert!(
        !is_tapped(&board.runner, board.captain),
        "nothing activated the proposed creature"
    );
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
    // The drive passed for P0.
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
    assert!(!is_tapped(&board.runner, board.captain));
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
    // No queue survives, so nothing passes for P0.
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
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
    // The drive passes for the new queue's in-flight activation.
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );
}

/// CR 733.2a: Monoist Gravliner's trigger goes on the stack and resolves inside
/// one dispatch; that push ends the queue, so no further activation is made.
#[test]
fn a_trigger_resolved_inside_one_boundary_still_ends_the_queue() {
    let (mut board, ()) = board_with("Monoist Gravliner", |_| ());
    for player in [P0, P1] {
        select_priority_passing_mode(
            board.runner.state_mut(),
            player,
            PriorityPassingMode::AutoPass,
        )
        .expect("a standing Auto-pass");
    }
    open_prompt(&mut board.runner, board.spacecraft);
    let result = board
        .runner
        .act(station(
            board.spacecraft,
            vec![board.bears_a, board.captain],
        ))
        .expect("CR 733.2a: one answer may propose several creatures");
    // Reach guard: the Stationed trigger resolved inside the dispatch.
    assert!(board.runner.state().objects[&board.bears_a].has_keyword(&Keyword::Deathtouch));
    assert!(queue(&board.runner).is_none());
    assert_eq!(counters(&board.runner, board.spacecraft), 4);
    assert_eq!(count_stationed(&result.events), 1);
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
    // No queue survives to pass for P0.
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
}

/// CR 307.5 + CR 733.2a: a new step ends the queue. At the resting activation
/// point both players stand on Auto-pass; P0's pass (exempt at ingress) lets
/// P1's standing pass end the main phase, and the step start clears the queue
/// before any later main-phase window could take its next activation.
#[test]
fn a_new_step_ends_the_queue() {
    let mut board = elevator_board();
    let turn = board.runner.state().turn_number;
    reach_the_activation_point_with(&mut board, |runner| {
        for player in [P0, P1] {
            select_priority_passing_mode(runner.state_mut(), player, PriorityPassingMode::AutoPass)
                .expect("a standing Auto-pass");
        }
    });
    assert!(queue(&board.runner).is_some());
    board
        .runner
        .act(GameAction::PassPriority)
        .expect("P0 passes");
    // Reach guard: the main phase ended.
    let state = board.runner.state();
    assert!(
        state.phase != Phase::PreCombatMain || state.turn_number != turn,
        "still in {:?} of turn {}",
        state.phase,
        state.turn_number
    );
    assert!(queue(&board.runner).is_none());
    assert_eq!(counters(&board.runner, board.spacecraft), 4);
}

/// CR 733.1a + CR 733.2a: the owner withdraws its queue from any state; an
/// opponent can't; with no queue the withdrawal changes nothing; and it works
/// from the open picker, which stays open.
#[test]
fn the_owner_stops_the_queue_from_any_state() {
    let mut board = elevator_board();
    install(&mut board);
    // The drive passed for P0.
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

/// CR 733.2b: casting a spell at the proposal's window is a different choice,
/// so ingress ends the queue. Cancelling the cast does not reinstate the
/// proposal: the owner has already made a different choice there.
#[test]
fn a_cancelled_cast_does_not_restore_the_queue() {
    let (mut board, bolt) = board_with("The Eternity Elevator", |scenario| {
        scenario.add_basic_land(P0, ManaColor::Red);
        scenario.add_bolt_to_hand(P0)
    });
    reach_the_activation_point(&mut board);
    assert!(queue(&board.runner).is_some());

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

    let result = board
        .runner
        .act(GameAction::CancelCast)
        .expect("P0 backs out of the cast");
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P0 }
    );
    assert!(
        board.runner.state().stack.is_empty(),
        "the cast was reversed"
    );
    assert!(queue(&board.runner).is_none());
    // The drive finds no queue: nothing is activated for P0.
    assert!(!is_tapped(&board.runner, board.captain));
    assert_eq!(board.runner.state().objects[&bolt].zone, Zone::Hand);
    assert_eq!(count_stationed(&result.events), 0);
}

/// An eliminated owner loses its queue; another player's elimination keeps it.
/// Four players, so two remain after both concessions and the game goes on.
#[test]
fn an_eliminated_owner_loses_the_queue() {
    let (mut board, ()) = board_in(
        GameScenario::new_with_format(FormatConfig::free_for_all(), 4, 42),
        "The Eternity Elevator",
        |_| (),
    );
    install(&mut board);
    assert!(queue(&board.runner).is_some());
    // The drive passed for P0.
    assert_eq!(
        board.runner.state().waiting_for,
        WaitingFor::Priority { player: P1 }
    );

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
