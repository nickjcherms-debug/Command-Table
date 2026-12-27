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

mod level_two {
    use super::*;
    use phase_ai::card_play::effects::{expected_deltas, Delta};

    #[test]
    fn lightning_bolt_expects_damage() {
        let face = db()
            .get_face_by_name("Lightning Bolt")
            .expect("Lightning Bolt");
        let (expected, unjudged) = expected_deltas(face);
        assert!(expected.contains(&Delta::DamageDealt), "{expected:?}");
        assert!(unjudged.is_empty(), "{unjudged:?}");
    }

    #[test]
    fn divination_draw_observed_passes() {
        let result = play_card(db(), "Divination", &quick());
        assert_eq!(result.status, Status::Pass, "{result:?}");
    }

    #[test]
    fn creature_with_a_trigger_is_unjudged() {
        // Its "enters" trigger has no level-2 judgement: the clause is listed, so the card can only be a look.
        let face = db()
            .get_face_by_name("Elvish Visionary")
            .expect("Elvish Visionary");
        let (expected, unjudged) = expected_deltas(face);
        assert!(expected.contains(&Delta::EnteredBattlefield));
        assert!(!unjudged.is_empty());
    }

    #[test]
    fn a_prevention_rider_is_not_expected_when_the_spell_resolves() {
        // Reverse Damage gains life when damage is prevented, after it has resolved.
        let face = db()
            .get_face_by_name("Reverse Damage")
            .expect("Reverse Damage");
        let (expected, unjudged) = expected_deltas(face);
        assert!(!expected.contains(&Delta::LifeChanged), "{expected:?}");
        assert!(!unjudged.is_empty());
    }
}

mod verdicts {
    use std::collections::BTreeSet;

    use phase_ai::card_play::effects::{judge, Delta, Resolution, Verdict};

    fn seen(deltas: &[Delta]) -> Resolution {
        Resolution {
            observed: deltas.iter().copied().collect(),
            countered: false,
        }
    }

    #[test]
    fn text_audit_finding_is_look_not_fail() {
        let expected: BTreeSet<_> = [Delta::CardsDrawn].into();
        let verdict = judge(
            Some("SilentDrop".into()),
            &expected,
            &[],
            &[seen(&[Delta::CardsDrawn])],
        );
        assert!(matches!(verdict, Verdict::Look(_)), "{verdict:?}");
    }

    #[test]
    fn missing_effect_fails() {
        let expected: BTreeSet<_> = [Delta::CardsDrawn].into();
        let verdict = judge(None, &expected, &[], &[seen(&[Delta::LifeChanged])]);
        assert!(matches!(verdict, Verdict::Fail(_)), "{verdict:?}");
    }

    #[test]
    fn all_countered_is_look() {
        let expected: BTreeSet<_> = [Delta::CardsDrawn].into();
        let countered = Resolution {
            countered: true,
            ..Resolution::default()
        };
        assert!(matches!(
            judge(None, &expected, &[], &[countered]),
            Verdict::Look(_)
        ));
    }

    #[test]
    fn expected_seen_passes_unless_clauses_unjudged() {
        let expected: BTreeSet<_> = [Delta::CardsDrawn].into();
        assert_eq!(
            judge(None, &expected, &[], &[seen(&[Delta::CardsDrawn])]),
            Verdict::Pass
        );
        assert!(matches!(
            judge(
                None,
                &expected,
                &["trigger".into()],
                &[seen(&[Delta::CardsDrawn])]
            ),
            Verdict::Look(_)
        ));
    }
}
