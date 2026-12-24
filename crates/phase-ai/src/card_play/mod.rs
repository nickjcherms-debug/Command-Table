//! The nightly card play check: plays one card in seeded AI-vs-AI games and
//! reports whether it played without errors.
//!
//! This only drives and observes the engine; every rules decision stays in the
//! engine and the AI.

pub mod deck;
pub mod effects;

use std::collections::{HashMap, HashSet};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::PathBuf;

use engine::database::{CardDatabase, ComboTable};
use engine::game::deck_loading::{load_and_hydrate_decks, resolve_deck_list, DeckList};
use engine::game::derived_views::ClientGameStateRef;
use engine::types::events::GameEvent;
use engine::types::game_state::{GameState, WaitingFor};
use engine::types::player::PlayerId;
use engine::types::zones::Zone;
use rand::rngs::StdRng;
use rand::SeedableRng;
use serde::Serialize;

use crate::auto_play::run_ai_actions_headless;
use crate::config::{create_config_for_players, AiDifficulty, Platform};
use crate::session::AiSession;

use deck::{test_deck, DeckError};
use effects::{expected_deltas, observed_deltas, Resolution};
use engine::game::coverage::audit_card_lines;
use engine::types::identifiers::ObjectId;

/// The same action budget `ai-duel` gives one game.
pub const MAX_TOTAL_ACTIONS: usize = 10_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Pass,
    Fail,
    Look,
    Infra,
}

#[derive(Debug, Clone, Serialize)]
pub struct CardResult {
    pub game: &'static str,
    pub card: String,
    pub status: Status,
    pub level: Option<u8>,
    pub error: Option<String>,
    pub seed: Option<u64>,
    pub games: u32,
    pub snapshot: Option<PathBuf>,
}

#[derive(Debug, Clone)]
pub struct PlayOptions {
    pub seeds: Vec<u64>,
    pub max_actions: usize,
    pub snapshot_dir: Option<PathBuf>,
}

impl Default for PlayOptions {
    fn default() -> Self {
        Self {
            seeds: (1..=6).collect(),
            max_actions: MAX_TOTAL_ACTIONS,
            snapshot_dir: None,
        }
    }
}

/// What one game showed about the card.
struct GameReport {
    played: bool,
    snapshot: Option<PathBuf>,
    resolutions: Vec<Resolution>,
}

impl CardResult {
    fn new(card: &str, status: Status) -> Self {
        Self {
            game: "mtg",
            card: card.to_string(),
            status,
            level: None,
            error: None,
            seed: None,
            games: 0,
            snapshot: None,
        }
    }
}

/// Play `card` in one seeded game per seed. `fail` on a panic, an engine
/// error or a stalled game; `look` when no game ever played the card.
pub fn play_card(db: &CardDatabase, card: &str, opts: &PlayOptions) -> CardResult {
    let deck = match test_deck(db, card) {
        Ok(deck) => deck,
        Err(DeckError::NotInDatabase) => {
            let mut result = CardResult::new(card, Status::Look);
            result.error = Some("not in card database".into());
            return result;
        }
    };
    let list = DeckList {
        player: deck.clone(),
        opponent: deck,
        ..Default::default()
    };
    let payload = resolve_deck_list(db, &ComboTable::default(), &list);

    let mut result = CardResult::new(card, Status::Look);
    let mut resolutions = Vec::new();
    for &seed in &opts.seeds {
        result.games += 1;
        let game = catch_unwind(AssertUnwindSafe(|| {
            let mut state = GameState::new_two_player(seed);
            load_and_hydrate_decks(&mut state, &payload, Some(db));
            engine::game::engine::start_game(&mut state);
            play_game(&mut state, card, seed, opts)
        }));
        let report = match game {
            Ok(Ok(report)) => report,
            Ok(Err(error)) => return fail(result, 1, seed, error),
            Err(panic) => return fail(result, 1, seed, panic_message(panic)),
        };
        if report.played {
            result.status = Status::Pass;
            result.seed.get_or_insert(seed);
        }
        if result.snapshot.is_none() {
            result.snapshot = report.snapshot;
        }
        resolutions.extend(report.resolutions);
    }
    if result.status == Status::Look {
        result.error = Some("never played in any game".into());
        return result;
    }
    level_two(db, card, result, &resolutions)
}

/// Level 2: the engine's reading against the card's text (the semantic audit),
/// then each resolution against the changes the parsed effects declare.
fn level_two(
    db: &CardDatabase,
    card: &str,
    mut result: CardResult,
    resolutions: &[Resolution],
) -> CardResult {
    let Some(face) = db.get_face_by_name(card) else {
        return result;
    };
    if let Some(text) = face.oracle_text.as_deref().filter(|t| !t.is_empty()) {
        if let Some(finding) = audit_card_lines(text, face).first() {
            let seed = result.seed.unwrap_or_default();
            return fail(
                result,
                2,
                seed,
                format!("the engine reads the card differently from its text: {finding:?}"),
            );
        }
    }
    let (expected, unjudged) = expected_deltas(face);
    let judged: Vec<_> = resolutions.iter().filter(|r| !r.countered).collect();
    if judged.is_empty() {
        result.status = Status::Look;
        result.error = Some("every cast of the card was countered".into());
    } else if !judged.iter().any(|r| expected.is_subset(&r.observed)) {
        let seed = result.seed.unwrap_or_default();
        let seen = &judged[0].observed;
        return fail(
            result,
            2,
            seed,
            format!("expected {expected:?} when it resolved, saw {seen:?}"),
        );
    } else if !unjudged.is_empty() {
        result.status = Status::Look;
        result.error = Some(format!("not judged by the check: {}", unjudged.join("; ")));
    }
    result
}

fn fail(mut result: CardResult, level: u8, seed: u64, error: String) -> CardResult {
    result.status = Status::Fail;
    result.level = Some(level);
    result.seed = Some(seed);
    result.error = Some(error);
    result
}

fn panic_message(panic: Box<dyn std::any::Any + Send>) -> String {
    panic
        .downcast_ref::<String>()
        .cloned()
        .or_else(|| panic.downcast_ref::<&str>().map(|s| s.to_string()))
        .unwrap_or_else(|| "panic".into())
}

fn object_named(state: &GameState, id: &engine::types::identifiers::ObjectId, card: &str) -> bool {
    state
        .objects
        .get(id)
        .is_some_and(|object| object.name.eq_ignore_ascii_case(card))
}

/// Whether seat 0 holds the card in hand at a decision point where it may act.
fn castable_in_hand(state: &GameState, card: &str) -> bool {
    matches!(state.waiting_for, WaitingFor::Priority { player } if player == PlayerId(0))
        && state.players[0]
            .hand
            .iter()
            .any(|id| object_named(state, id, card))
}

fn play_game(
    state: &mut GameState,
    card: &str,
    seed: u64,
    opts: &PlayOptions,
) -> Result<GameReport, String> {
    let players: HashSet<PlayerId> = [PlayerId(0), PlayerId(1)].into();
    let config =
        create_config_for_players(AiDifficulty::Medium, Platform::Native, 2).into_measurement(seed);
    let configs: HashMap<PlayerId, _> =
        [(PlayerId(0), config.clone()), (PlayerId(1), config)].into();
    let mut rng = StdRng::seed_from_u64(seed);
    let session = AiSession::arc_from_game(state);
    let mut report = GameReport {
        played: false,
        snapshot: None,
        resolutions: Vec::new(),
    };
    // The card on the stack, and what has happened since it was cast.
    let mut pending: Option<(ObjectId, Resolution)> = None;
    let mut actions = 0;

    loop {
        if report.snapshot.is_none() && castable_in_hand(state, card) {
            report.snapshot = write_snapshot(state, card, seed, opts)?;
        }
        let run = run_ai_actions_headless(state, &players, &configs, &mut rng, &session);
        if run.is_empty() {
            return match state.waiting_for {
                WaitingFor::GameOver { .. } => Ok(report),
                ref waiting => Err(format!(
                    "game stalled on turn {}: no AI action while waiting for {waiting:?}",
                    state.turn_number
                )),
            };
        }
        for result in &run {
            if let Some((_, resolution)) = &mut pending {
                resolution.observed.extend(observed_deltas(&result.events));
            }
            for event in &result.events {
                match event {
                    GameEvent::ZoneChanged {
                        object_id,
                        from,
                        to,
                        ..
                    } if *from == Some(Zone::Hand)
                        && object_named(&result.state, object_id, card) =>
                    {
                        match to {
                            Zone::Stack => {
                                report.played = true;
                                pending = Some((*object_id, Resolution::default()));
                            }
                            // A land played, or a permanent put straight onto the battlefield.
                            Zone::Battlefield => {
                                report.played = true;
                                report.resolutions.push(Resolution {
                                    observed: observed_deltas(&result.events),
                                    countered: false,
                                });
                            }
                            _ => {}
                        }
                    }
                    GameEvent::SpellCountered { object_id, .. } => {
                        if let Some((id, resolution)) = &mut pending {
                            resolution.countered |= id == object_id;
                        }
                    }
                    GameEvent::ZoneChanged {
                        object_id,
                        from: Some(Zone::Stack),
                        ..
                    } if pending.as_ref().is_some_and(|(id, _)| id == object_id) => {
                        if let Some((_, resolution)) = pending.take() {
                            report.resolutions.push(resolution);
                        }
                    }
                    _ => {}
                }
            }
        }
        actions += run.len();
        if actions >= opts.max_actions {
            return Err(format!(
                "game made no progress to an end within {} actions (turn {})",
                opts.max_actions, state.turn_number
            ));
        }
    }
}

/// Saves the seat-0 client view (the same projection the WASM bridge sends) the
/// first time the card could be played, for the browser check.
fn write_snapshot(
    state: &GameState,
    card: &str,
    seed: u64,
    opts: &PlayOptions,
) -> Result<Option<PathBuf>, String> {
    let Some(dir) = &opts.snapshot_dir else {
        return Ok(None);
    };
    let slug: String = card
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    let path = dir.join(format!("mtg-{slug}-{seed}.json"));
    let view = ClientGameStateRef::wrap(state, Some(PlayerId(0)));
    let json = serde_json::to_vec(&view).map_err(|e| format!("snapshot: {e}"))?;
    std::fs::create_dir_all(dir).map_err(|e| format!("snapshot: {e}"))?;
    std::fs::write(&path, json).map_err(|e| format!("snapshot: {e}"))?;
    Ok(Some(path))
}
