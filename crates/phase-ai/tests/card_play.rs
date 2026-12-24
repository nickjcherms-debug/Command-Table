//! The nightly card play check (`card-play`), on the integration card fixture.

use engine::database::CardDatabase;
use engine::game::coverage::card_face_has_unimplemented_parts;
use phase_ai::card_play::deck::{test_deck, FILLER};
use phase_ai::card_play::{play_card, PlayOptions, Status};

fn db() -> &'static CardDatabase {
    static DB: std::sync::OnceLock<CardDatabase> = std::sync::OnceLock::new();
    DB.get_or_init(|| {
        CardDatabase::from_integration_fixture_cached().expect("integration card fixture")
    })
}

fn quick() -> PlayOptions {
    PlayOptions {
        seeds: vec![1, 2],
        ..PlayOptions::default()
    }
}

#[test]
fn plays_vanilla_creature_passes() {
    let result = play_card(db(), "Grizzly Bears", &quick());
    assert_eq!(result.status, Status::Pass, "{result:?}");
    assert_eq!(result.level, None);
    assert!(result.games >= 1);
}

#[test]
fn plays_split_card_by_full_name() {
    let result = play_card(db(), "Fire // Ice", &quick());
    assert_ne!(result.status, Status::Fail, "{result:?}");
    assert_eq!(result.card, "Fire // Ice");
}

#[test]
fn card_never_played_is_look() {
    // No game at all, so the card is never played: that is a look, never a failure.
    let opts = PlayOptions {
        seeds: Vec::new(),
        ..PlayOptions::default()
    };
    let result = play_card(db(), "Grizzly Bears", &opts);
    assert_eq!(result.status, Status::Look, "{result:?}");
    assert_eq!(result.error.as_deref(), Some("never played in any game"));
}

#[test]
fn card_missing_from_database_is_look() {
    let result = play_card(db(), "No Such Card Exists Anywhere", &quick());
    assert_eq!(result.status, Status::Look);
    assert_eq!(result.error.as_deref(), Some("not in card database"));
}

#[test]
fn test_deck_is_sixty() {
    let deck = test_deck(db(), "Grizzly Bears").expect("deck");
    assert_eq!(deck.main_deck.len(), 60);
    let bears = deck
        .main_deck
        .iter()
        .filter(|n| *n == "Grizzly Bears")
        .count();
    // 8 copies under test, and Grizzly Bears is also green's filler.
    assert!(bears >= 8);
    let lands = deck.main_deck.iter().filter(|n| *n == "Forest").count();
    assert_eq!(lands, 24);
}

#[test]
fn filler_cards_are_supported() {
    assert_eq!(
        FILLER,
        [
            "Savannah Lions",
            "Wind Drake",
            "Walking Corpse",
            "Raging Goblin",
            "Grizzly Bears",
            "Ornithopter",
        ]
    );
    for name in FILLER
        .iter()
        .chain(&["Plains", "Island", "Swamp", "Mountain", "Forest", "Wastes"])
    {
        let face = db()
            .get_face_by_name(name)
            .unwrap_or_else(|| panic!("{name} in fixture"));
        assert!(
            !card_face_has_unimplemented_parts(face),
            "{name} fully supported"
        );
    }
}
