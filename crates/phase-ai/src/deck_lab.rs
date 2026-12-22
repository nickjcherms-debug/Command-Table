//! Deck Lab readings for the browser: a deck's colour sources against its
//! colour demand, and one AI-vs-AI Commander pod game for win-rate batches.
//!
//! Both are thin compositions of existing building blocks:
//! [`crate::mana_colors::land_produced_color_types`] decides what a card can
//! produce, [`engine::game::mana_payment::outer_cost_color_demand`] what its
//! cost demands, and the pod game is [`crate::duel_suite`]'s measurement-mode
//! `drive_game` loop widened to a Commander table.

use std::collections::{HashMap, HashSet};

use engine::database::CardDatabase;
use engine::game::deck_loading::{load_and_hydrate_decks, DeckPayload};
use engine::game::mana_payment::{mana_type_to_demand_index, outer_cost_color_demand, ColorDemand};
use engine::types::format::FormatConfig;
use engine::types::game_state::{GameState, WaitingFor};
use engine::types::player::PlayerId;
use rand::rngs::StdRng;
use rand::SeedableRng;
use serde::Serialize;

use crate::auto_play::run_ai_actions_headless;
use crate::config::{create_config_for_players, AiConfig, AiDifficulty, Platform};
use crate::mana_colors::land_produced_color_types;

/// Colour sources and colour demand of a deck, per copy, in WUBRG order.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct ColorSources {
    /// CR 106.1a: how many cards can produce each of the five colours.
    pub sources: ColorDemand,
    /// Coloured pips in the deck's mana costs, per colour.
    pub pips: ColorDemand,
    /// Card names the database does not know; they count toward neither.
    pub unknown: Vec<String>,
}

/// Counts each card's producible colours and costed pips, `count` times.
pub fn deck_color_sources<'a>(
    db: &CardDatabase,
    cards: impl IntoIterator<Item = (&'a str, u32)>,
) -> ColorSources {
    let mut result = ColorSources::default();
    for (name, count) in cards {
        let Some(face) = db.get_face_by_name(name) else {
            result.unknown.push(name.to_string());
            continue;
        };
        for color in land_produced_color_types(&face.card_type.subtypes, &face.abilities) {
            if let Some(index) = mana_type_to_demand_index(color) {
                result.sources[index] += count;
            }
        }
        for (index, pips) in outer_cost_color_demand(&face.mana_cost).iter().enumerate() {
            result.pips[index] += pips * count;
        }
    }
    result
}

/// The outcome of one AI pod game.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct PodGame {
    /// The winning seat, or `None` for a draw or a game stopped at the action cap.
    pub winner: Option<u8>,
    pub turns: u32,
}

/// Plays one Commander game with every seat driven by the AI, from `payload`'s
/// seats (player first, then opponent, then `ai_decks`). Runs in measurement mode,
/// so the result is a function of the inputs and `seed`, not of host speed.
pub fn play_ai_pod_game(
    db: Option<&CardDatabase>,
    payload: &DeckPayload,
    players: u8,
    seed: u64,
    difficulty: AiDifficulty,
    action_cap: usize,
) -> PodGame {
    let mut state = GameState::new(FormatConfig::commander(), players, seed);
    load_and_hydrate_decks(&mut state, payload, db);
    engine::game::engine::start_game(&mut state);

    let platform = if cfg!(target_arch = "wasm32") {
        Platform::Wasm
    } else {
        Platform::Native
    };
    let config = create_config_for_players(difficulty, platform, players).into_measurement(seed);
    let ai_players: HashSet<PlayerId> = (0..players).map(PlayerId).collect();
    let ai_configs: HashMap<PlayerId, AiConfig> = ai_players
        .iter()
        .map(|&player| (player, config.clone()))
        .collect();

    let mut total_actions = 0;
    let mut ai_rng = StdRng::seed_from_u64(seed);
    let ai_session = crate::session::AiSession::arc_from_game(&state);
    loop {
        let results = run_ai_actions_headless(
            &mut state,
            &ai_players,
            &ai_configs,
            &mut ai_rng,
            &ai_session,
        );
        if results.is_empty() {
            break;
        }
        total_actions += results.len();
        if total_actions >= action_cap {
            break;
        }
    }

    // CR 104.2a: the game reports its winner once every opponent has left it.
    let winner = match &state.waiting_for {
        WaitingFor::GameOver { winner } => winner.as_ref().map(|player| player.0),
        _ => None,
    };
    PodGame {
        winner,
        turns: state.turn_number,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::shared_integration_card_db;

    #[test]
    fn counts_sources_and_pips_per_copy_in_wubrg_order() {
        let deck = [
            ("Forest", 2),
            ("Island", 1),
            ("Watery Grave", 1),
            ("Llanowar Elves", 1),
            ("Sol Ring", 1),
            ("Counterspell", 2),
            ("Lightning Bolt", 1),
            ("Grizzly Bears", 1),
        ];
        let result = deck_color_sources(shared_integration_card_db(), deck);
        // Forests and Llanowar Elves make green; Island and Watery Grave blue; Watery Grave black.
        // Sol Ring makes only colourless, which is not a colour.
        assert_eq!(result.sources, [0, 2, 1, 0, 3]);
        // Counterspell {U}{U} twice; Lightning Bolt {R}; Llanowar Elves {G}; Grizzly Bears {1}{G}.
        assert_eq!(result.pips, [0, 4, 0, 1, 2]);
        assert!(result.unknown.is_empty());
    }

    #[test]
    fn reports_unknown_cards_without_counting_them() {
        let result = deck_color_sources(shared_integration_card_db(), [("Not A Real Card", 3)]);
        assert_eq!(
            result,
            ColorSources {
                unknown: vec!["Not A Real Card".into()],
                ..Default::default()
            }
        );
    }
}
