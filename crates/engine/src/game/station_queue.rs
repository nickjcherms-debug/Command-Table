//! The Station queue: a shortcut proposal (CR 733.2a) of consecutive Station
//! activations (CR 702.184a), one chosen creature per activation.
//!
//! One Station answer may list several creatures. The first is tapped for the
//! activation announced now; the rest become `GameState::station_queue`, each
//! to be activated at its own sorcery-timed window (CR 307.5 + CR 602.5d) after
//! the previous activation resolves. This module is the single owner of that
//! field: every install, advance and retirement routes through it.
//!
//! [`next_beat`] is the pure, state-defined answer to "what does the proposal
//! say happens next?". It never consults priority-passing modes: a proposal
//! names its choices, whatever standing preferences the owner keeps.
//!
//! The drive (`engine::drive_station_queue`) is the consumer of [`next_beat`]:
//! after the outermost boundary of a submitted action it takes each proposed
//! `Pass` and `Activate` for the owner as an ordinary nested action (CR 733.2c),
//! until another player must choose or the proposal ends.

use std::collections::VecDeque;

use crate::game::game_object::ObjectIncarnationRefExt;
use crate::types::actions::GameAction;
use crate::types::game_state::{GameState, StationQueue, WaitingFor};
use crate::types::identifiers::{ObjectId, ObjectIncarnationRef};
use crate::types::player::PlayerId;

use super::engine::EngineError;

/// What a live Station queue proposes at the current state.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum QueueBeat {
    /// No queue, or the proposal is waiting on someone else's decision.
    Idle,
    /// CR 117.3c + CR 117.4: the owner holds priority with only the in-flight
    /// activation on the stack; the proposal passes so it can resolve.
    Pass,
    /// CR 117.3b + CR 702.184a: the in-flight activation resolved, the owner has
    /// priority, and the next proposed creature can pay the next activation.
    Activate,
    /// CR 733.2a + CR 733.2b: the proposal reached its ending point, or the state
    /// no longer offers its next choice; it ends.
    Retire,
}

/// CR 733.2a: the next game choice the live Station queue proposes, judged from
/// the state alone.
pub(crate) fn next_beat(state: &GameState) -> QueueBeat {
    let Some(queue) = state.station_queue.as_deref() else {
        return QueueBeat::Idle;
    };
    // A finished game, or an owner who left it, has no next proposed choice.
    if matches!(state.waiting_for, WaitingFor::GameOver { .. })
        || !super::players::is_alive(state, queue.owner)
    {
        return QueueBeat::Retire;
    }
    let priority_holder = match &state.waiting_for {
        WaitingFor::Priority { player } => Some(*player),
        _ => None,
    };
    if state.stack.iter().any(|entry| entry.id == queue.in_flight) {
        // CR 733.2a: the proposal predicted only its own activation on the stack;
        // any other object there is a conditional outcome it can't include.
        if state.stack.len() != 1 {
            return QueueBeat::Retire;
        }
        return if priority_holder == Some(queue.owner) {
            QueueBeat::Pass
        } else {
            QueueBeat::Idle
        };
    }
    match priority_holder {
        // A prompt (including the Station picker) is open: nothing is proposed
        // until a priority window returns.
        None => QueueBeat::Idle,
        // CR 117.3b: after a resolution the active player (the owner, whose main
        // phase this is) receives priority; any other holder means the proposal's
        // window passed.
        Some(holder) if holder != queue.owner => QueueBeat::Retire,
        Some(_) => {
            let Some(front) = queue.remaining.front() else {
                // CR 733.2a: every proposed activation was taken; the ending point.
                return QueueBeat::Retire;
            };
            // CR 702.184a + CR 307.5: the Station permanent and the next creature
            // are the ones proposed, and the activation is legal now (the single
            // Station legality authority, timing included).
            let offered = queue.spacecraft.is_current(state)
                && front.is_current(state)
                && super::engine::station_activation_offer(
                    state,
                    queue.owner,
                    queue.spacecraft.object_id,
                )
                .is_ok_and(|eligible| eligible.contains(&front.object_id));
            if offered {
                QueueBeat::Activate
            } else {
                QueueBeat::Retire
            }
        }
    }
}

/// CR 733.2a: what the live Station queue proposes, read for the drive.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct QueueProposal {
    /// The player who proposed the queue; every proposed choice is theirs.
    pub(crate) owner: PlayerId,
    /// The Station permanent each proposed activation is of.
    pub(crate) spacecraft_id: ObjectId,
    /// The creature the next proposed activation taps, if any remain.
    pub(crate) next_creature: Option<ObjectId>,
    /// How many proposed activations have not been announced yet.
    pub(crate) remaining: usize,
}

/// CR 733.2a: the live queue's proposal, if a queue is live.
pub(crate) fn proposal(state: &GameState) -> Option<QueueProposal> {
    let queue = state.station_queue.as_deref()?;
    Some(QueueProposal {
        owner: queue.owner,
        spacecraft_id: queue.spacecraft.object_id,
        next_creature: queue.remaining.front().map(|front| front.object_id),
        remaining: queue.remaining.len(),
    })
}

/// CR 733.2a + CR 733.2c: whether the live queue's next proposed choice is an
/// activation by `player`. That window belongs to the proposal, so no standing
/// auto-pass of the owner passes it.
pub(crate) fn proposes_activation_for(state: &GameState, player: PlayerId) -> bool {
    state
        .station_queue
        .as_deref()
        .is_some_and(|queue| queue.owner == player)
        && next_beat(state) == QueueBeat::Activate
}

/// Whether the drive may have anything to take after `action`: a queue is live,
/// or the action is a Station answer listing more than one creature (the only
/// way a queue comes into existence, [`record_selection`]).
pub(crate) fn may_drive(state: &GameState, action: &GameAction) -> bool {
    state.station_queue.is_some()
        || matches!(
            action,
            GameAction::ActivateStation { creature_ids, .. } if creature_ids.len() > 1
        )
}

/// CR 733.2a: at the end of an action boundary, a queue whose next beat is
/// `Retire` ends.
pub(crate) fn settle(state: &mut GameState) {
    if matches!(next_beat(state), QueueBeat::Retire) {
        state.station_queue = None;
    }
}

/// CR 733.2b + CR 733.2c: a game choice at a priority window other than the one
/// the live queue proposed shortens the proposal there, so it ends. Passing
/// priority (or consenting to passes), a preference or other submitter-scoped
/// action, conceding, and the owner opening the queue's own Station permanent
/// are not such a choice.
pub(crate) fn retire_if_divergent(
    state: &mut GameState,
    semantic_owner: PlayerId,
    action: &GameAction,
) {
    let Some(queue) = state.station_queue.as_deref() else {
        return;
    };
    if !matches!(state.waiting_for, WaitingFor::Priority { .. }) {
        return;
    }
    let proposed_choice = semantic_owner == queue.owner
        && matches!(
            action,
            GameAction::ActivateStation {
                spacecraft_id,
                creature_ids,
            } if *spacecraft_id == queue.spacecraft.object_id && creature_ids.is_empty()
        );
    if action.is_pass_intent()
        || action.is_submitter_scoped()
        || matches!(action, GameAction::Concede { .. })
        || proposed_choice
    {
        return;
    }
    state.station_queue = None;
}

/// Take the queue out of the state before a Station answer is announced, so the
/// announcement's own stack push never reads it ([`note_stack_push`]). The
/// queue is returned, to be advanced, only when the answer is the single
/// creature the queue proposes next, by its owner, for its Station permanent.
/// CR 733.2b: any other answer (a different single pick, or a fresh list that
/// replaces the proposal) drops it.
pub(crate) fn take_for_selection(
    state: &mut GameState,
    player: PlayerId,
    spacecraft_id: ObjectId,
    creature_ids: &[ObjectId],
) -> Option<Box<StationQueue>> {
    let queue = state.station_queue.take()?;
    let (&first, rest) = creature_ids.split_first()?;
    let advances = rest.is_empty()
        && queue.owner == player
        && queue.spacecraft.object_id == spacecraft_id
        && queue
            .remaining
            .front()
            .is_some_and(|front| front.object_id == first && front.is_current(state));
    advances.then_some(queue)
}

/// Record a Station answer that was announced with stack entry `in_flight`.
/// CR 733.2a: a non-empty `rest` installs a fresh queue proposing those
/// creatures in order; otherwise a `carried` queue (from
/// [`take_for_selection`]) advances past the creature just tapped.
pub(crate) fn record_selection(
    state: &mut GameState,
    player: PlayerId,
    spacecraft_id: ObjectId,
    rest: &[ObjectId],
    carried: Option<Box<StationQueue>>,
    in_flight: ObjectId,
) {
    if !rest.is_empty() {
        let pin = |id: &ObjectId| state.objects.get(id).map(ObjectIncarnationRef::from_object);
        let Some(spacecraft) = pin(&spacecraft_id) else {
            return;
        };
        let Some(remaining) = rest.iter().map(pin).collect::<Option<VecDeque<_>>>() else {
            return;
        };
        state.station_queue = Some(Box::new(StationQueue {
            owner: player,
            spacecraft,
            remaining,
            in_flight,
        }));
    } else if let Some(mut queue) = carried {
        queue.remaining.pop_front();
        queue.in_flight = in_flight;
        state.station_queue = Some(queue);
    }
}

/// CR 733.1a + CR 733.2a: the proposer withdraws its own proposal. Only the
/// queue's owner, or the player authorized to submit the owner's decisions,
/// may stop it. With no queue there is nothing to stop.
pub(crate) fn cancel(state: &mut GameState, actor: PlayerId) -> Result<(), EngineError> {
    let Some(queue) = state.station_queue.as_deref() else {
        return Ok(());
    };
    if actor == queue.owner
        || actor == super::turn_control::authorized_submitter_for_player(state, queue.owner)
    {
        state.station_queue = None;
        Ok(())
    } else {
        Err(EngineError::ActionNotAllowed(
            "Only the player who queued these activations can stop them".to_string(),
        ))
    }
}

/// End any live queue (a new step, or backing out of the Station picker).
pub(crate) fn clear(state: &mut GameState) {
    state.station_queue = None;
}

/// End the queue `player` owns, if any (the player left the game).
pub(crate) fn forget_player(state: &mut GameState, player: PlayerId) {
    if state
        .station_queue
        .as_deref()
        .is_some_and(|queue| queue.owner == player)
    {
        state.station_queue = None;
    }
}

/// CR 733.2a: a shortcut can't include conditional actions. An object put on
/// the stack while a queue is live is one the proposal did not predict, so the
/// queue ends. The queue's own activations are pushed while it is held out of
/// the state by [`take_for_selection`].
pub(crate) fn note_stack_push(state: &mut GameState) {
    state.station_queue = None;
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::engine::new_game;
    use crate::game::zones::create_object;
    use crate::types::ability::KeywordAction;
    use crate::types::card_type::CoreType;
    use crate::types::game_state::{PriorityPassingMode, StackEntry, StackEntryKind};
    use crate::types::identifiers::CardId;
    use crate::types::keywords::Keyword;
    use crate::types::phase::Phase;
    use crate::types::zones::Zone;

    const P0: PlayerId = PlayerId(0);
    const P1: PlayerId = PlayerId(1);

    struct Fixture {
        state: GameState,
        spacecraft: ObjectId,
        first: ObjectId,
        second: ObjectId,
    }

    fn creature(state: &mut GameState, card: u64, name: &str) -> ObjectId {
        let id = create_object(state, CardId(card), P0, name.to_string(), Zone::Battlefield);
        let obj = state.objects.get_mut(&id).unwrap();
        obj.card_types.core_types.push(CoreType::Creature);
        obj.set_power(Some(2));
        obj.set_toughness(Some(2));
        obj.set_copiable_base_power(Some(2));
        obj.set_copiable_base_toughness(Some(2));
        id
    }

    /// P0's precombat main phase with a Station permanent (standing in for The
    /// Eternity Elevator) and two untapped 2/2 creatures (Grizzly Bears), and a
    /// queue whose in-flight activation already resolved, proposing `second`.
    fn fixture() -> Fixture {
        let mut state = new_game(42);
        state.turn_number = 2;
        state.phase = Phase::PreCombatMain;
        state.active_player = P0;
        state.priority_player = P0;
        state.waiting_for = WaitingFor::Priority { player: P0 };
        let spacecraft = create_object(
            &mut state,
            CardId(300),
            P0,
            "The Eternity Elevator".to_string(),
            Zone::Battlefield,
        );
        {
            let obj = state.objects.get_mut(&spacecraft).unwrap();
            obj.card_types.core_types.push(CoreType::Artifact);
            obj.card_types.subtypes.push("Spacecraft".to_string());
            obj.keywords.push(Keyword::Station);
        }
        let first = creature(&mut state, 301, "Grizzly Bears");
        let second = creature(&mut state, 302, "Grizzly Bears");
        let pin = |state: &GameState, id: ObjectId| {
            ObjectIncarnationRef::from_object(&state.objects[&id])
        };
        let queue = StationQueue {
            owner: P0,
            spacecraft: pin(&state, spacecraft),
            remaining: VecDeque::from([pin(&state, second)]),
            in_flight: ObjectId(9_000),
        };
        state.station_queue = Some(Box::new(queue));
        Fixture {
            state,
            spacecraft,
            first,
            second,
        }
    }

    fn station_entry(
        state: &GameState,
        id: ObjectId,
        spacecraft: ObjectId,
        paid: ObjectId,
    ) -> StackEntry {
        StackEntry {
            id,
            source_id: spacecraft,
            controller: P0,
            kind: StackEntryKind::KeywordAction {
                action: KeywordAction::Station {
                    source: ObjectIncarnationRef::from_object(&state.objects[&spacecraft]),
                    paid_creature_id: paid,
                    snapshot_power: 2,
                },
            },
        }
    }

    /// The fixture with its in-flight activation on the stack (tapping `first`).
    fn in_flight_fixture() -> Fixture {
        let mut fixture = fixture();
        fixture
            .state
            .objects
            .get_mut(&fixture.first)
            .unwrap()
            .tapped = true;
        let entry = station_entry(
            &fixture.state,
            ObjectId(9_000),
            fixture.spacecraft,
            fixture.first,
        );
        fixture.state.stack.push_back(entry);
        fixture
    }

    #[test]
    fn no_queue_is_idle() {
        let mut state = fixture().state;
        state.station_queue = None;
        assert_eq!(next_beat(&state), QueueBeat::Idle);
    }

    #[test]
    fn in_flight_alone_with_the_owner_holding_priority_passes() {
        let mut state = in_flight_fixture().state;
        assert_eq!(next_beat(&state), QueueBeat::Pass);
        // A8: the proposal never consults priority-passing modes.
        state
            .priority_passing_modes
            .insert(P0, PriorityPassingMode::FullControl);
        assert_eq!(next_beat(&state), QueueBeat::Pass);
    }

    #[test]
    fn in_flight_alone_with_another_holder_is_idle() {
        let mut state = in_flight_fixture().state;
        state.waiting_for = WaitingFor::Priority { player: P1 };
        assert_eq!(next_beat(&state), QueueBeat::Idle);
    }

    #[test]
    fn in_flight_with_another_object_on_the_stack_retires() {
        let Fixture {
            mut state,
            spacecraft,
            second,
            ..
        } = in_flight_fixture();
        let other = station_entry(&state, ObjectId(9_001), spacecraft, second);
        state.stack.push_back(other);
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn resolved_in_flight_with_a_valid_next_creature_activates() {
        let state = fixture().state;
        assert_eq!(next_beat(&state), QueueBeat::Activate);
    }

    #[test]
    fn a_tapped_next_creature_retires() {
        let Fixture {
            mut state, second, ..
        } = fixture();
        assert_eq!(next_beat(&state), QueueBeat::Activate);
        state.objects.get_mut(&second).unwrap().tapped = true;
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn a_new_incarnation_of_the_next_creature_retires() {
        let Fixture {
            mut state, second, ..
        } = fixture();
        assert_eq!(next_beat(&state), QueueBeat::Activate);
        state.objects.get_mut(&second).unwrap().bump_incarnation();
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn a_spacecraft_under_another_controller_retires() {
        let Fixture {
            mut state,
            spacecraft,
            ..
        } = fixture();
        assert_eq!(next_beat(&state), QueueBeat::Activate);
        state.objects.get_mut(&spacecraft).unwrap().controller = P1;
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn leaving_the_main_phase_retires() {
        let mut state = fixture().state;
        assert_eq!(next_beat(&state), QueueBeat::Activate);
        state.phase = Phase::BeginCombat;
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn an_empty_remainder_retires() {
        let mut state = fixture().state;
        assert_eq!(next_beat(&state), QueueBeat::Activate);
        state.station_queue.as_mut().unwrap().remaining.clear();
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn another_priority_holder_after_resolution_retires() {
        let mut state = fixture().state;
        assert_eq!(next_beat(&state), QueueBeat::Activate);
        state.waiting_for = WaitingFor::Priority { player: P1 };
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn an_open_station_picker_is_idle() {
        let Fixture {
            mut state,
            spacecraft,
            first,
            second,
        } = fixture();
        state.waiting_for = WaitingFor::StationTarget {
            player: P0,
            spacecraft_id: spacecraft,
            eligible_creatures: vec![first, second],
            contributions: vec![2, 2],
            max_selected: 2,
        };
        assert_eq!(next_beat(&state), QueueBeat::Idle);
    }

    #[test]
    fn a_finished_game_retires() {
        let mut state = fixture().state;
        assert_eq!(next_beat(&state), QueueBeat::Activate);
        state.waiting_for = WaitingFor::GameOver { winner: Some(P1) };
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn an_eliminated_owner_retires() {
        let mut state = fixture().state;
        assert_eq!(next_beat(&state), QueueBeat::Activate);
        state.waiting_for = WaitingFor::Priority { player: P1 };
        state
            .players
            .iter_mut()
            .find(|player| player.id == P0)
            .unwrap()
            .is_eliminated = true;
        assert_eq!(next_beat(&state), QueueBeat::Retire);

        // With the in-flight entry alone on the stack another holder would be
        // `Idle`; an eliminated owner still retires.
        let mut state = in_flight_fixture().state;
        state.waiting_for = WaitingFor::Priority { player: P1 };
        assert_eq!(next_beat(&state), QueueBeat::Idle);
        state
            .players
            .iter_mut()
            .find(|player| player.id == P0)
            .unwrap()
            .is_eliminated = true;
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn proposes_activation_only_for_the_owner_at_its_activation_window() {
        let state = fixture().state;
        assert!(proposes_activation_for(&state, P0));
        assert!(!proposes_activation_for(&state, P1));
        // The in-flight activation on the stack: the beat is `Pass`, not an
        // activation, so the owner's standing passes still apply there.
        let state = in_flight_fixture().state;
        assert_eq!(next_beat(&state), QueueBeat::Pass);
        assert!(!proposes_activation_for(&state, P0));
        let mut state = fixture().state;
        state.station_queue = None;
        assert!(!proposes_activation_for(&state, P0));
    }

    #[test]
    fn a_phased_out_next_creature_retires() {
        let Fixture {
            mut state, second, ..
        } = fixture();
        assert_eq!(next_beat(&state), QueueBeat::Activate);
        let mut events = Vec::new();
        crate::game::phasing::phase_out_object(
            &mut state,
            second,
            crate::game::game_object::PhaseOutCause::Directly,
            &mut events,
        );
        assert_eq!(next_beat(&state), QueueBeat::Retire);
    }

    #[test]
    fn proposal_reports_the_owner_permanent_and_next_creature() {
        let Fixture {
            mut state,
            spacecraft,
            second,
            ..
        } = fixture();
        assert_eq!(
            proposal(&state),
            Some(QueueProposal {
                owner: P0,
                spacecraft_id: spacecraft,
                next_creature: Some(second),
                remaining: 1,
            })
        );
        state.station_queue = None;
        assert_eq!(proposal(&state), None);
    }

    /// Opens the Station prompt and answers it with the queue's next creature,
    /// each through `engine::apply` (the outermost action wrapper).
    fn take_the_proposed_activation(state: &mut GameState, spacecraft: ObjectId, next: ObjectId) {
        crate::game::engine::apply(
            state,
            P0,
            GameAction::ActivateStation {
                spacecraft_id: spacecraft,
                creature_ids: vec![],
            },
        )
        .expect("the owner opens the queue's Station permanent");
        assert!(matches!(
            state.waiting_for,
            WaitingFor::StationTarget { player: P0, .. }
        ));
        crate::game::engine::apply(
            state,
            P0,
            GameAction::ActivateStation {
                spacecraft_id: spacecraft,
                creature_ids: vec![next],
            },
        )
        .expect("the owner picks the proposed creature");
    }

    #[test]
    fn a_boundary_at_the_activation_point_drives_outside_probes_only() {
        // (a) Outside a probe the drive passes for the owner after the pick.
        let Fixture {
            mut state,
            spacecraft,
            second,
            ..
        } = fixture();
        take_the_proposed_activation(&mut state, spacecraft, second);
        assert!(state.objects[&second].tapped);
        assert_eq!(state.stack.len(), 1);
        assert_eq!(state.waiting_for, WaitingFor::Priority { player: P1 });
        let queue = state.station_queue.as_deref().expect("the queue advanced");
        assert!(queue.remaining.is_empty());
        assert_eq!(queue.in_flight, state.stack[0].id);

        // (b) Inside a simulation probe nothing drives: the owner keeps priority.
        let Fixture {
            mut state,
            spacecraft,
            second,
            ..
        } = fixture();
        let _probe = crate::game::engine::SimulationProbeGuard::enter();
        take_the_proposed_activation(&mut state, spacecraft, second);
        assert!(state.objects[&second].tapped);
        assert_eq!(state.stack.len(), 1);
        assert_eq!(state.waiting_for, WaitingFor::Priority { player: P0 });
    }

    #[test]
    fn a_replayed_stack_push_ends_the_queue() {
        use crate::types::resolved_commands::ResolvedRulesCommand;

        let Fixture {
            state,
            spacecraft,
            first,
            ..
        } = fixture();
        // The replay starts from the state before the performed push.
        let mut replay = state.clone();
        let mut live = state;
        let mut events = Vec::new();
        let entry = station_entry(&live, ObjectId(9_001), spacecraft, first);
        crate::game::stack::push_to_stack(&mut live, entry, &mut events);
        let command = live
            .resolved_rules_journal
            .entries()
            .iter()
            .rev()
            .find_map(|entry| match entry.command.clone() {
                Some(ResolvedRulesCommand::StackPush(command)) => Some(*command),
                _ => None,
            })
            .expect("the push is journaled");
        assert!(replay.station_queue.is_some());
        crate::game::stack::apply_resolved_stack_push(&mut replay, &command)
            .expect("replays against its predecessor");
        assert_eq!(replay.stack.len(), 1);
        assert!(replay.station_queue.is_none());
    }

    #[test]
    fn forget_player_clears_only_the_owners_queue() {
        let mut state = fixture().state;
        forget_player(&mut state, P1);
        assert!(state.station_queue.is_some());
        forget_player(&mut state, P0);
        assert!(state.station_queue.is_none());
    }
}
