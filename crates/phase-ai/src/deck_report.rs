//! Deck Lab's "Analyze my deck": what a commander deck does well and where it
//! is lacking, judged area by area against common deck-building guides.
//!
//! The counts come from the structural readings in
//! [`engine::analysis::deck_signals`] and from [`crate::deck_lab`]. The guides
//! are published deck-building advice, not rules, so no rules annotation
//! applies to them.

use std::collections::HashSet;

use engine::analysis::deck_signals::{
    average_mana_value_centi, deck_signals, resolve_bracket_sections, DeckCard, DeckSignalKind,
};
use engine::database::CardDatabase;
use engine::game::deck_loading::PlayerDeckList;
use engine::types::card_type::CoreType;
use engine::types::mana::ManaColor;
use serde::Serialize;

use crate::deck_lab::{deck_color_sources, goldfish, ColorSources, Goldfish};

/// The library size the guides below were written for.
const GUIDE_LIBRARY: f32 = 99.0;

/// What a finding is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DeckArea {
    Lands,
    Ramp,
    CardDraw,
    Interaction,
    Sweepers,
    Curve,
    CommanderTiming,
    ColorBalance,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Verdict {
    Strength,
    OnTrack,
    TooLow,
    TooHigh,
}

/// A measured value and the range the guide asks for, in one unit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(tag = "unit", rename_all = "snake_case")]
pub enum Measure {
    Cards {
        value: u32,
        low: u32,
        high: u32,
    },
    /// Mana value in integer hundredths.
    ManaValue {
        value: u32,
        low: u32,
        high: u32,
    },
    /// `value` is `None` when it doesn't happen in most games.
    Turn {
        value: Option<u32>,
        low: u32,
        high: u32,
    },
    /// One colour's share of the deck's coloured sources, in percent, against
    /// its share of the coloured pips.
    ColorShare {
        color: ManaColor,
        value: u32,
        low: u32,
        high: u32,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DeckFinding {
    pub area: DeckArea,
    pub verdict: Verdict,
    pub measure: Measure,
    /// The deck's cards behind a card count, in deck order; empty for the other
    /// measures and for lands.
    pub cards: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DeckReport {
    pub findings: Vec<DeckFinding>,
    /// Names the card database doesn't know; no finding counts them.
    pub unknown: Vec<String>,
}

/// Judges a commander deck. `None` without a commander or a known library card.
pub fn deck_report(db: &CardDatabase, deck: &PlayerDeckList) -> Option<DeckReport> {
    let signals = deck_signals(deck, db)?;
    let goldfish = goldfish(db, deck)?;
    if goldfish.library == 0 {
        return None;
    }
    let resolved = resolve_bracket_sections(deck, db);
    let in_kinds = |kinds: &[DeckSignalKind]| -> Vec<&DeckCard<'_>> {
        let names: HashSet<&str> = kinds
            .iter()
            .filter_map(|kind| signals.readings.get(kind))
            .flat_map(|reading| reading.contributing.iter().map(String::as_str))
            .collect();
        resolved
            .cards
            .iter()
            .filter(|card| names.contains(card.face.name.as_str()))
            .collect()
    };
    let ramp = in_kinds(&[
        DeckSignalKind::ManaProducers,
        DeckSignalKind::LandFetch,
        DeckSignalKind::ExtraLandDrops,
    ]);
    let draw = in_kinds(&[
        DeckSignalKind::CardAdvantage,
        DeckSignalKind::RepeatableDraw,
        DeckSignalKind::PlayFromExile,
    ]);
    let interaction = in_kinds(&[DeckSignalKind::Counterspells, DeckSignalKind::SpotRemoval]);
    let sweepers = in_kinds(&[DeckSignalKind::Sweepers]);

    let library = goldfish.library;
    let mut findings = Vec::new();
    if let Some(average) = average_mana_value_centi(&resolved.cards).map(u32::from) {
        let mut counted = HashSet::new();
        let cheap = ramp
            .iter()
            .chain(&draw)
            .filter(|card| {
                card.mana_value <= 2
                    && !card.face.card_type.core_types.contains(&CoreType::Land)
                    && counted.insert(card.face.name.as_str())
            })
            .map(|card| card.count)
            .sum();
        findings.push(lands_finding(goldfish.lands, average, cheap, library));
        findings.push(curve_finding(average));
    }
    // The Command Zone template's ramp, card advantage and targeted disruption
    // counts, and the 2-4 board wipes of its earlier edition.
    for (area, cards, low, high) in [
        (DeckArea::Ramp, ramp, 8, 10),
        (DeckArea::CardDraw, draw, 8, 12),
        (DeckArea::Interaction, interaction, 8, 12),
        (DeckArea::Sweepers, sweepers, 2, 4),
    ] {
        findings.push(count_finding(area, &cards, low, high, library));
    }
    findings.push(commander_finding(&goldfish));
    let sources = deck_color_sources(
        db,
        deck.commander
            .iter()
            .chain(&deck.main_deck)
            .map(|name| (name.as_str(), 1)),
    );
    findings.extend(color_finding(&sources));

    Some(DeckReport {
        findings,
        unknown: resolved.unresolved,
    })
}

fn for_library(cards: f32, library: u32) -> f32 {
    cards * library as f32 / GUIDE_LIBRARY
}

/// Frank Karsten's land count for a 99-card library: 31.42 + 3.13 per point of
/// average mana value, less 0.28 per ramp or draw spell costing two or less.
fn lands_finding(lands: u32, average_centi: u32, cheap: u32, library: u32) -> DeckFinding {
    let wanted =
        for_library(31.42 + 3.13 * average_centi as f32 / 100.0, library) - 0.28 * cheap as f32;
    let wanted = wanted.round().max(1.0) as u32;
    // The formula is tuned to hit land drops; most tables run a land or two fewer.
    let (low, high) = (wanted.saturating_sub(2), wanted + 1);
    let verdict = if lands < low {
        Verdict::TooLow
    } else if lands > high + 1 {
        Verdict::TooHigh
    } else if lands <= high {
        Verdict::Strength
    } else {
        Verdict::OnTrack
    };
    DeckFinding {
        area: DeckArea::Lands,
        verdict,
        measure: Measure::Cards {
            value: lands,
            low,
            high,
        },
        cards: Vec::new(),
    }
}

/// An average of 3.5 or more is where deck-building guides start asking for
/// extra lands and ramp.
fn curve_finding(average_centi: u32) -> DeckFinding {
    let (low, high) = (0, 350);
    let verdict = match average_centi {
        0..=300 => Verdict::Strength,
        301..=350 => Verdict::OnTrack,
        _ => Verdict::TooHigh,
    };
    DeckFinding {
        area: DeckArea::Curve,
        verdict,
        measure: Measure::ManaValue {
            value: average_centi,
            low,
            high,
        },
        cards: Vec::new(),
    }
}

/// Having more than the guide's count is never held against the deck.
fn count_finding(
    area: DeckArea,
    cards: &[&DeckCard<'_>],
    low: u32,
    high: u32,
    library: u32,
) -> DeckFinding {
    let scaled = |count: u32| for_library(count as f32, library).round().max(1.0) as u32;
    let (low, high) = (scaled(low), scaled(high));
    let value = cards.iter().map(|card| card.count).sum();
    let verdict = if value < low {
        Verdict::TooLow
    } else if value >= high {
        Verdict::Strength
    } else {
        Verdict::OnTrack
    };
    DeckFinding {
        area,
        verdict,
        measure: Measure::Cards { value, low, high },
        cards: cards.iter().map(|card| card.face.name.clone()).collect(),
    }
}

/// On curve means cast on the turn that matches its mana value.
fn commander_finding(goldfish: &Goldfish) -> DeckFinding {
    let low = goldfish.commander_mana_value.max(1);
    let high = low + 1;
    let value = goldfish.rates.median_commander_turn;
    let verdict = match value {
        Some(turn) if turn <= low => Verdict::Strength,
        Some(turn) if turn <= high => Verdict::OnTrack,
        _ => Verdict::TooHigh,
    };
    DeckFinding {
        area: DeckArea::CommanderTiming,
        verdict,
        measure: Measure::Turn { value, low, high },
        cards: Vec::new(),
    }
}

/// How far below its share of the pips a colour's share of the sources may
/// fall, in percentage points.
const COLOR_SLACK: u32 = 10;

/// The colour whose sources fall furthest short of its pips. `None` for a deck
/// that asks for fewer than two colours: nothing competes for its lands.
fn color_finding(sources: &ColorSources) -> Option<DeckFinding> {
    let asked: Vec<usize> = (0..5).filter(|&i| sources.pips[i] > 0).collect();
    if asked.len() < 2 {
        return None;
    }
    let total = |counts: &[u32; 5]| asked.iter().map(|&i| counts[i]).sum::<u32>();
    let share = |counts: &[u32; 5], i: usize| {
        (counts[i] as f32 * 100.0 / total(counts).max(1) as f32).round() as u32
    };
    let (index, have, want) = asked
        .iter()
        .map(|&i| (i, share(&sources.sources, i), share(&sources.pips, i)))
        .max_by_key(|&(_, have, want)| want as i32 - have as i32)?;
    let short = want.saturating_sub(have);
    let verdict = if short > COLOR_SLACK {
        Verdict::TooLow
    } else if short > COLOR_SLACK / 2 {
        Verdict::OnTrack
    } else {
        Verdict::Strength
    };
    Some(DeckFinding {
        area: DeckArea::ColorBalance,
        verdict,
        measure: Measure::ColorShare {
            color: ManaColor::ALL[index],
            value: have,
            low: want.saturating_sub(COLOR_SLACK),
            high: want,
        },
        cards: Vec::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::shared_integration_card_db;

    fn verdict_of(finding: &DeckFinding) -> Verdict {
        finding.verdict
    }

    fn report(cards: &[(&str, usize)]) -> DeckReport {
        let deck = PlayerDeckList {
            commander: vec!["Grizzly Bears".into()],
            main_deck: cards
                .iter()
                .flat_map(|&(name, count)| std::iter::repeat_n(name.to_string(), count))
                .collect(),
            ..Default::default()
        };
        deck_report(shared_integration_card_db(), &deck).expect("commander deck")
    }

    fn finding(report: &DeckReport, area: DeckArea) -> &DeckFinding {
        report
            .findings
            .iter()
            .find(|finding| finding.area == area)
            .expect("area is judged")
    }

    #[test]
    fn land_guide_follows_the_formula_and_scales_with_the_library() {
        // 31.42 + 3.13 * 3 - 0.28 * 10 = 38.01.
        let judged = |lands| lands_finding(lands, 300, 10, 99);
        assert_eq!(
            judged(38).measure,
            Measure::Cards {
                value: 38,
                low: 36,
                high: 39
            }
        );
        assert_eq!(verdict_of(&judged(35)), Verdict::TooLow);
        assert_eq!(verdict_of(&judged(36)), Verdict::Strength);
        assert_eq!(verdict_of(&judged(40)), Verdict::OnTrack);
        assert_eq!(verdict_of(&judged(41)), Verdict::TooHigh);
        // A 59-card library: (31.42 + 9.39) * 59 / 99 = 24.3.
        assert_eq!(
            verdict_of(&lands_finding(24, 300, 0, 59)),
            Verdict::Strength
        );
    }

    #[test]
    fn a_curve_is_too_high_above_three_and_a_half() {
        for (average, verdict) in [
            (300, Verdict::Strength),
            (301, Verdict::OnTrack),
            (350, Verdict::OnTrack),
            (351, Verdict::TooHigh),
        ] {
            assert_eq!(curve_finding(average).verdict, verdict, "{average}");
        }
    }

    #[test]
    fn counts_copies_and_names_the_cards_behind_them() {
        let report = report(&[
            ("Forest", 37),
            ("Llanowar Elves", 10),
            ("Sol Ring", 2),
            ("Lightning Bolt", 1),
            ("Grizzly Bears", 49),
        ]);
        let ramp = finding(&report, DeckArea::Ramp);
        assert_eq!(
            ramp.measure,
            Measure::Cards {
                value: 12,
                low: 8,
                high: 10
            }
        );
        assert_eq!(ramp.verdict, Verdict::Strength);
        assert_eq!(ramp.cards, ["Llanowar Elves", "Sol Ring"]);
        let removal = finding(&report, DeckArea::Interaction);
        assert_eq!(removal.verdict, Verdict::TooLow);
        assert_eq!(removal.cards, ["Lightning Bolt"]);
        let draw = finding(&report, DeckArea::CardDraw);
        assert_eq!((draw.verdict, draw.cards.len()), (Verdict::TooLow, 0));
    }

    #[test]
    fn a_commander_the_deck_cannot_cast_in_most_games_is_late() {
        let no_lands = report(&[("Lightning Bolt", 99)]);
        let commander = finding(&no_lands, DeckArea::CommanderTiming);
        assert_eq!(commander.verdict, Verdict::TooHigh);
        assert!(matches!(
            commander.measure,
            Measure::Turn { value: None, .. }
        ));
        let all_lands = report(&[("Forest", 99)]);
        assert_eq!(
            finding(&all_lands, DeckArea::CommanderTiming).verdict,
            Verdict::Strength
        );
    }

    #[test]
    fn names_the_colour_its_lands_support_least() {
        let sources = |sources, pips| ColorSources {
            sources,
            pips,
            unknown: Vec::new(),
        };
        // Blue is half the pips and a tenth of the sources.
        let short = color_finding(&sources([27, 3, 0, 0, 0], [20, 20, 0, 0, 0])).unwrap();
        assert_eq!(short.verdict, Verdict::TooLow);
        assert!(matches!(
            short.measure,
            Measure::ColorShare {
                color: ManaColor::Blue,
                value: 10,
                high: 50,
                ..
            }
        ));
        let even = color_finding(&sources([15, 15, 0, 0, 0], [20, 20, 0, 0, 0])).unwrap();
        assert_eq!(even.verdict, Verdict::Strength);
        // One colour, whatever else the lands could make.
        assert!(color_finding(&sources([30, 9, 0, 0, 0], [20, 0, 0, 0, 0])).is_none());
    }

    #[test]
    fn a_deck_without_a_commander_is_not_judged() {
        let deck = PlayerDeckList {
            main_deck: vec!["Forest".into(); 60],
            ..Default::default()
        };
        assert!(deck_report(shared_integration_card_db(), &deck).is_none());
    }

    #[test]
    fn unknown_names_are_reported_and_not_counted() {
        let report = report(&[("Forest", 37), ("Not A Real Card", 1)]);
        assert_eq!(report.unknown, ["Not A Real Card"]);
    }
}
