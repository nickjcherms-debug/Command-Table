//! Deck Lab readings for the browser: a deck's colour sources against its
//! colour demand, and one AI-vs-AI Commander pod game for win-rate batches.
//!
//! Both are thin compositions of existing building blocks:
//! [`crate::mana_colors::land_produced_color_types`] decides what a card can
//! produce, [`engine::game::mana_payment::outer_cost_color_demand`] what its
//! cost demands, and the pod game is [`crate::duel_suite`]'s measurement-mode
//! `drive_game` loop widened to a Commander table.

use std::collections::{BTreeSet, HashMap, HashSet};

use engine::analysis::deck_signals::mana_ramp::is_mana_dork_parts;
use engine::analysis::deck_signals::resolve_bracket_sections;
use engine::database::CardDatabase;
use engine::game::deck_loading::{load_and_hydrate_decks, DeckPayload, PlayerDeckList};
use engine::game::mana_payment::{mana_type_to_demand_index, outer_cost_color_demand, ColorDemand};
use engine::types::card_type::CoreType;
use engine::types::format::FormatConfig;
use engine::types::game_state::{GameState, WaitingFor};
use engine::types::player::PlayerId;
use rand::rngs::StdRng;
use rand::seq::SliceRandom;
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

/// How many turns the goldfish model plays.
pub const GOLDFISH_TURNS: usize = 8;
const GOLDFISH_GAMES: u32 = 5_000;
const GOLDFISH_SEED: u64 = 1;
const OPENING_HAND: usize = 7;
/// Policy, not a rule: keep whatever the fourth hand is.
const MAX_MULLIGANS: u32 = 3;

/// A card as the goldfish model sees it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GoldfishCard {
    /// Any land: one land drop, one mana from the next untap.
    Land,
    /// CR 605.1a: a creature or artifact with a tap mana ability.
    Ramp {
        mana_value: u32,
    },
    Spell {
        mana_value: u32,
    },
}

/// Goldfish odds over many solitaire games, each a fraction of games played.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct GoldfishRates {
    pub games: u32,
    /// Games that took at least one mulligan.
    pub mulligan_rate: f32,
    /// Index `t` is the share of games whose commander was cast by turn `t + 1`.
    pub commander_by_turn: Vec<f32>,
    /// `None` when the commander is cast in fewer than half the games.
    pub median_commander_turn: Option<u32>,
    pub four_lands_by_turn_four: f32,
    pub two_or_fewer_lands_on_turn_three: f32,
}

/// A deck's goldfish reading: what was counted, and the odds.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Goldfish {
    pub library: u32,
    pub lands: u32,
    pub ramp: u32,
    pub commander_mana_value: u32,
    pub unknown: Vec<String>,
    pub rates: GoldfishRates,
}

/// Plays the deck alone for [`GOLDFISH_TURNS`] turns, many times, with a fixed
/// seed so the same deck always reads the same. `None` without a commander.
///
/// shortcut: every land and mana producer makes one mana of any colour; colour
/// needs and multi-mana rocks are ignored. Upgrade once colour sources feed in.
pub fn goldfish(db: &CardDatabase, deck: &PlayerDeckList) -> Option<Goldfish> {
    if deck.commander.is_empty() {
        return None;
    }
    let resolved = resolve_bracket_sections(deck, db);
    let mut library = Vec::new();
    let mut commander_mana_value = 0;
    for card in &resolved.cards {
        let commander_copies = deck
            .commander
            .iter()
            .filter(|name| name.eq_ignore_ascii_case(&card.face.name))
            .count() as u32;
        if commander_copies > 0 {
            commander_mana_value = commander_mana_value.max(card.mana_value);
        }
        let core_types = &card.face.card_type.core_types;
        let kind = if core_types.contains(&CoreType::Land) {
            GoldfishCard::Land
        } else if is_mana_dork_parts(core_types, &card.face.abilities) {
            GoldfishCard::Ramp {
                mana_value: card.mana_value,
            }
        } else {
            GoldfishCard::Spell {
                mana_value: card.mana_value,
            }
        };
        let copies = card.count.saturating_sub(commander_copies) as usize;
        library.extend(std::iter::repeat_n(kind, copies));
    }
    let count =
        |wanted: fn(&GoldfishCard) -> bool| library.iter().filter(|c| wanted(c)).count() as u32;
    Some(Goldfish {
        library: library.len() as u32,
        lands: count(|c| matches!(c, GoldfishCard::Land)),
        ramp: count(|c| matches!(c, GoldfishCard::Ramp { .. })),
        commander_mana_value,
        unknown: resolved.unresolved,
        rates: goldfish_rates_for_library(
            &library,
            commander_mana_value,
            GOLDFISH_GAMES,
            GOLDFISH_SEED,
        ),
    })
}

/// CR 103.5 + CR 103.5c: London mulligan; in a multiplayer game the first one
/// puts no card on the bottom.
fn cards_to_bottom(mulligans: u32) -> usize {
    mulligans.saturating_sub(1) as usize
}

struct GoldfishGame {
    mulligans: u32,
    commander_turn: Option<u32>,
    lands_after_turn: [u32; GOLDFISH_TURNS],
}

fn goldfish_rates_for_library(
    library: &[GoldfishCard],
    commander_mana_value: u32,
    games: u32,
    seed: u64,
) -> GoldfishRates {
    let mut rng = StdRng::seed_from_u64(seed);
    let played: Vec<GoldfishGame> = (0..games)
        .map(|_| play_goldfish_game(library, commander_mana_value, &mut rng))
        .collect();
    let share = |hits: usize| hits as f32 / games.max(1) as f32;
    let commander_by_turn = (1..=GOLDFISH_TURNS as u32)
        .map(|turn| {
            share(
                played
                    .iter()
                    .filter(|g| g.commander_turn.is_some_and(|t| t <= turn))
                    .count(),
            )
        })
        .collect();
    let mut turns: Vec<u32> = played
        .iter()
        .map(|g| g.commander_turn.unwrap_or(u32::MAX))
        .collect();
    turns.sort_unstable();
    let median = turns
        .get(turns.len() / 2)
        .copied()
        .filter(|&t| t != u32::MAX);
    GoldfishRates {
        games,
        mulligan_rate: share(played.iter().filter(|g| g.mulligans > 0).count()),
        commander_by_turn,
        median_commander_turn: median,
        four_lands_by_turn_four: share(
            played.iter().filter(|g| g.lands_after_turn[3] >= 4).count(),
        ),
        two_or_fewer_lands_on_turn_three: share(
            played.iter().filter(|g| g.lands_after_turn[2] <= 2).count(),
        ),
    }
}

fn play_goldfish_game(
    library: &[GoldfishCard],
    commander_mana_value: u32,
    rng: &mut StdRng,
) -> GoldfishGame {
    let mut deck = library.to_vec();
    let mut mulligans = 0;
    let mut hand = loop {
        deck.shuffle(rng);
        let hand: Vec<GoldfishCard> = deck.iter().take(OPENING_HAND).copied().collect();
        let lands = hand
            .iter()
            .filter(|c| matches!(c, GoldfishCard::Land))
            .count();
        if (2..=5).contains(&lands) || mulligans == MAX_MULLIGANS {
            break hand;
        }
        mulligans += 1;
    };
    // Bottom the costliest non-lands first.
    hand.sort_by_key(|card| match card {
        GoldfishCard::Land => (1, 0),
        GoldfishCard::Ramp { mana_value } | GoldfishCard::Spell { mana_value } => {
            (0, u32::MAX - mana_value)
        }
    });
    let bottomed: Vec<GoldfishCard> = hand
        .drain(..cards_to_bottom(mulligans).min(hand.len()))
        .collect();
    let mut draws = deck.into_iter().skip(OPENING_HAND).chain(bottomed);

    let (mut lands, mut rocks, mut commander_turn) = (0, 0, None);
    let mut lands_after_turn = [0; GOLDFISH_TURNS];
    for turn in 1..=GOLDFISH_TURNS as u32 {
        // CR 103.8c: in a multiplayer game nobody skips their first draw.
        hand.extend(draws.next());
        if let Some(at) = hand.iter().position(|c| matches!(c, GoldfishCard::Land)) {
            hand.swap_remove(at);
            lands += 1;
        }
        let mut available = lands + rocks;
        if commander_turn.is_none() && available >= commander_mana_value {
            commander_turn = Some(turn);
            available -= commander_mana_value;
        }
        // Cheapest ramp first; it makes mana from the next turn (CR 302.6 for dorks).
        hand.sort_by_key(|card| match card {
            GoldfishCard::Ramp { mana_value } => *mana_value,
            _ => u32::MAX,
        });
        while let Some(GoldfishCard::Ramp { mana_value }) = hand.first().copied() {
            if mana_value > available {
                break;
            }
            hand.remove(0);
            available -= mana_value;
            rocks += 1;
        }
        lands_after_turn[turn as usize - 1] = lands;
    }
    GoldfishGame {
        mulligans,
        commander_turn,
        lands_after_turn,
    }
}

/// The outcome of one AI pod game.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PodGame {
    /// The winning seat, or `None` for a draw or a game stopped at the action cap.
    pub winner: Option<u8>,
    /// Turns taken by all seats together.
    pub turns: u32,
    /// Turns taken by the seat that took the most: the table's round count,
    /// which stays right after a player leaves the game.
    pub rounds: u32,
    /// Cards that reached an effect the engine cannot perform, sorted by name.
    /// A game that lists any is not evidence about the deck.
    pub unsupported_cards: Vec<String>,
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
        rounds: rounds_played(&state),
        unsupported_cards: unsupported_cards_reached(db, &state),
    }
}

fn rounds_played(state: &GameState) -> u32 {
    state
        .players
        .iter()
        .map(|player| player.turns_taken)
        .max()
        .unwrap_or(0)
}

/// Names for the engine's runtime record of unsupported behaviour. An entry the
/// database cannot name (a token is recorded by name already) passes through.
fn unsupported_cards_reached(db: Option<&CardDatabase>, state: &GameState) -> Vec<String> {
    let names: BTreeSet<String> = state
        .unimplemented_oracle_ids
        .iter()
        .map(|id| {
            db.and_then(|db| db.get_face_by_oracle_id(id))
                .map_or_else(|| id.clone(), |face| face.name.clone())
        })
        .collect();
    names.into_iter().collect()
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

    fn goldfish_rates(library: &[GoldfishCard], commander_mana_value: u32) -> GoldfishRates {
        goldfish_rates_for_library(library, commander_mana_value, 2_000, 7)
    }

    #[test]
    fn first_mulligan_is_free_and_later_ones_bottom_one_card_each() {
        assert_eq!(cards_to_bottom(0), 0);
        assert_eq!(cards_to_bottom(1), 0);
        assert_eq!(cards_to_bottom(2), 1);
        assert_eq!(cards_to_bottom(3), 2);
    }

    #[test]
    fn an_all_land_deck_always_mulligans_and_casts_a_three_drop_commander_on_turn_three() {
        let rates = goldfish_rates(&[GoldfishCard::Land; 99], 3);
        assert_eq!(rates.mulligan_rate, 1.0);
        assert_eq!(rates.commander_by_turn[1], 0.0);
        assert_eq!(rates.commander_by_turn[2], 1.0);
        assert_eq!(rates.median_commander_turn, Some(3));
        assert_eq!(rates.four_lands_by_turn_four, 1.0);
        assert_eq!(rates.two_or_fewer_lands_on_turn_three, 0.0);
    }

    #[test]
    fn mana_rocks_bring_a_six_drop_commander_out_sooner_than_spells_of_the_same_cost() {
        let mut ramp = vec![GoldfishCard::Land; 40];
        let mut spells = ramp.clone();
        ramp.extend([GoldfishCard::Ramp { mana_value: 1 }; 59]);
        spells.extend([GoldfishCard::Spell { mana_value: 1 }; 59]);
        let with_ramp = goldfish_rates(&ramp, 6);
        let without = goldfish_rates(&spells, 6);
        assert!(with_ramp.commander_by_turn[5] > without.commander_by_turn[5] + 0.2);
        assert!(with_ramp
            .commander_by_turn
            .windows(2)
            .all(|pair| pair[0] <= pair[1]));
    }

    #[test]
    fn goldfish_reads_lands_ramp_and_commander_cost_from_the_card_database() {
        let mut main_deck = vec!["Forest".to_string(); 38];
        main_deck.extend(
            [
                "Llanowar Elves",
                "Sol Ring",
                "Grizzly Bears",
                "Not A Real Card",
            ]
            .map(String::from),
        );
        let deck = PlayerDeckList {
            commander: vec!["Grizzly Bears".into()],
            main_deck,
            ..Default::default()
        };
        let result = goldfish(shared_integration_card_db(), &deck).expect("deck has a commander");
        assert_eq!((result.library, result.lands, result.ramp), (41, 38, 2));
        assert_eq!(result.commander_mana_value, 2);
        assert_eq!(result.unknown, vec!["Not A Real Card".to_string()]);
        assert_eq!(result.rates.commander_by_turn.len(), GOLDFISH_TURNS);
    }

    #[test]
    fn rounds_are_the_most_turns_any_seat_took() {
        let mut state = GameState::new(FormatConfig::commander(), 4, 1);
        for (player, turns) in state.players.iter_mut().zip([6, 6, 2, 5]) {
            player.turns_taken = turns;
        }
        assert_eq!(rounds_played(&state), 6);
    }

    #[test]
    fn unsupported_cards_are_named_once_and_unknown_ids_pass_through() {
        let db = shared_integration_card_db();
        let bolt = db.get_face_by_name("Lightning Bolt").expect("fixture card");
        let id = bolt.scryfall_oracle_id.clone().expect("oracle id");
        let mut state = GameState::new(FormatConfig::commander(), 4, 1);
        assert!(unsupported_cards_reached(Some(db), &state).is_empty());
        state.unimplemented_oracle_ids.insert(id);
        state
            .unimplemented_oracle_ids
            .insert("Goblin Token".to_string());
        assert_eq!(
            unsupported_cards_reached(Some(db), &state),
            ["Goblin Token", "Lightning Bolt"]
        );
    }

    #[test]
    fn goldfish_needs_a_commander() {
        let deck = PlayerDeckList {
            main_deck: vec!["Forest".into(); 60],
            ..Default::default()
        };
        assert!(goldfish(shared_integration_card_db(), &deck).is_none());
    }
}
