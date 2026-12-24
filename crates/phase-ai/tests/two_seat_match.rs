//! Exercise the native two-seat loop from the opening roll to library exhaustion.
//! Identical land decks isolate opening hands, passes, cleanup and the first draw.

use std::collections::{HashMap, HashSet};

use engine::game::apply;
use engine::game::engine::start_game;
use engine::game::zones::create_object;
use engine::types::actions::{GameAction, MulliganChoice};
use engine::types::card_type::CoreType;
use engine::types::game_state::{GameState, WaitingFor};
use engine::types::identifiers::CardId;
use engine::types::player::PlayerId;
use engine::types::zones::Zone;
use phase_ai::auto_play::run_ai_actions;
use phase_ai::config::{create_config, AiDifficulty, Platform};
use rand::rngs::SmallRng;
use rand::SeedableRng;

#[test]
fn two_seats_play_from_roll_to_deck_exhaustion() {
    let mut state = GameState::new_two_player(42);
    let seats = [PlayerId(0), PlayerId(1)];
    for (index, seat) in seats.into_iter().enumerate() {
        for copy in 0..60 {
            let id = create_object(
                &mut state,
                CardId(index as u64 * 100 + copy),
                seat,
                "Forest".to_string(),
                Zone::Library,
            );
            let land = state.objects.get_mut(&id).expect("newly created land");
            land.card_types.core_types.push(CoreType::Land);
            land.card_types.subtypes.push("Forest".to_string());
        }
    }
    start_game(&mut state);
    let WaitingFor::ChooseStartingPlayer { player, .. } = state.waiting_for else {
        panic!("expected the opening roll");
    };
    apply(
        &mut state,
        player,
        GameAction::ChooseStartingPlayer { player },
    )
    .expect("roll winner chooses to play first");
    while let WaitingFor::MulliganDecision { pending, .. } = &state.waiting_for {
        let seat = pending.first().expect("pending keeper").player;
        apply(
            &mut state,
            seat,
            GameAction::MulliganDecision {
                choice: MulliganChoice::Keep,
            },
        )
        .expect("keep seven");
    }

    let players: HashSet<_> = seats.into_iter().collect();
    let configs: HashMap<_, _> = seats
        .into_iter()
        .map(|seat| (seat, create_config(AiDifficulty::Easy, Platform::Native)))
        .collect();
    let mut rng = SmallRng::seed_from_u64(42);
    let session = phase_ai::session::AiSession::arc_from_game(&state);
    let mut actions = 0;
    while !matches!(state.waiting_for, WaitingFor::GameOver { .. }) {
        let batch = run_ai_actions(&mut state, &players, &configs, &mut rng, &session);
        assert!(!batch.is_empty(), "stalled at {:?}", state.waiting_for);
        actions += batch.len();
        assert!(actions < 10000, "match exceeded its action budget");
    }
    assert!(state.turn_number > 100);
    assert_eq!(
        state.waiting_for,
        WaitingFor::GameOver {
            winner: Some(player)
        }
    );
}
