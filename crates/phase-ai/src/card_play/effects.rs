//! Level 2 of the nightly card play check: what the engine's parsed abilities
//! say a card does, against what the game showed when it resolved.
//!
//! An observer only: an effect with no `Delta` here is "unjudged", which can
//! only make the card a `look`, never a `fail`.

use std::collections::BTreeSet;

use engine::types::ability::{AbilityDefinition, AbilityKind, Effect, SubAbilityLink};
use engine::types::card::CardFace;
use engine::types::events::GameEvent;
use engine::types::zones::Zone;
use engine::types::CoreType;
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
pub enum Delta {
    LifeChanged,
    DamageDealt,
    CardsDrawn,
    Discarded,
    Milled,
    LeftBattlefield,
    Exiled,
    TokenCreated,
    CountersChanged,
    PowerToughnessChanged,
    TapChanged,
    EnteredBattlefield,
}

/// The change a parsed effect must leave in the game, where one is observable.
fn delta_of(effect: &Effect) -> Option<Delta> {
    // The wildcard sends every other effect to "unjudged" (a look), never to a failure.
    match effect {
        Effect::DealDamage { .. }
        | Effect::DamageAll { .. }
        | Effect::DamageEachPlayer { .. }
        | Effect::EachDealsDamageEqualToPower { .. }
        | Effect::Fight { .. } => Some(Delta::DamageDealt),
        Effect::Draw { .. } => Some(Delta::CardsDrawn),
        Effect::GainLife { .. } | Effect::LoseLife { .. } | Effect::SetLifeTotal { .. } => {
            Some(Delta::LifeChanged)
        }
        Effect::Destroy { .. }
        | Effect::DestroyAll { .. }
        | Effect::Sacrifice { .. }
        | Effect::Bounce { .. }
        | Effect::BounceAll { .. } => Some(Delta::LeftBattlefield),
        Effect::Token { .. } => Some(Delta::TokenCreated),
        Effect::PutCounter { .. } | Effect::PutCounterAll { .. } | Effect::RemoveCounter { .. } => {
            Some(Delta::CountersChanged)
        }
        Effect::Pump { .. } | Effect::PumpAll { .. } => Some(Delta::PowerToughnessChanged),
        Effect::SetTapState { .. } => Some(Delta::TapChanged),
        Effect::DiscardCard { .. } | Effect::Discard { .. } => Some(Delta::Discarded),
        Effect::Mill { .. } => Some(Delta::Milled),
        _ => None,
    }
}

/// Every instruction of the chain, with whether it runs as the ability resolves.
fn walk<'a>(
    ability: &'a AbilityDefinition,
    resolves_now: bool,
    out: &mut Vec<(&'a AbilityDefinition, bool)>,
) {
    out.push((ability, resolves_now));
    if let Some(sub) = &ability.sub_ability {
        // CR 615.5: a prevention's rider happens when damage is prevented, not now.
        let is_prevention_rider = matches!(*ability.effect, Effect::PreventDamage { .. })
            && sub.sub_link == SubAbilityLink::ContinuationStep;
        walk(sub, resolves_now && !is_prevention_rider, out);
    }
}

fn clause(ability: &AbilityDefinition) -> String {
    ability
        .description
        .clone()
        .unwrap_or_else(|| format!("{:?}", ability.effect).chars().take(80).collect())
}

/// The deltas the card's spell abilities declare, and the clauses (triggers,
/// statics, activated abilities, unmapped effects) level 2 cannot judge.
pub fn expected_deltas(face: &CardFace) -> (BTreeSet<Delta>, Vec<String>) {
    let mut expected = BTreeSet::new();
    let mut unjudged = Vec::new();
    let is_spell = face
        .card_type
        .core_types
        .iter()
        .any(|t| matches!(t, CoreType::Instant | CoreType::Sorcery));
    if !is_spell && !face.card_type.core_types.contains(&CoreType::Land) {
        expected.insert(Delta::EnteredBattlefield);
    }
    for root in &face.abilities {
        let mut chain = Vec::new();
        walk(root, true, &mut chain);
        for (ability, resolves_now) in chain {
            match (
                resolves_now && ability.kind == AbilityKind::Spell && is_spell,
                delta_of(&ability.effect),
            ) {
                (true, Some(delta)) => {
                    expected.insert(delta);
                }
                _ => unjudged.push(clause(ability)),
            }
        }
    }
    unjudged.extend(
        face.triggers
            .iter()
            .map(|t| format!("trigger: {:?}", t.mode)),
    );
    unjudged.extend(
        face.static_abilities
            .iter()
            .map(|s| format!("static: {:?}", s.mode)),
    );
    unjudged.extend(
        face.replacements
            .iter()
            .map(|r| format!("replacement: {:?}", r.mode)),
    );
    (expected, unjudged)
}

/// The deltas a run of game events shows.
pub fn observed_deltas<'a>(events: impl IntoIterator<Item = &'a GameEvent>) -> BTreeSet<Delta> {
    let mut seen = BTreeSet::new();
    for event in events {
        let delta = match event {
            GameEvent::LifeChanged { .. } => Some(Delta::LifeChanged),
            GameEvent::DamageDealt { .. } | GameEvent::CombatDamageDealtToPlayer { .. } => {
                Some(Delta::DamageDealt)
            }
            GameEvent::CardsDrawn { .. } | GameEvent::CardDrawn { .. } => Some(Delta::CardsDrawn),
            GameEvent::Discarded { .. } => Some(Delta::Discarded),
            GameEvent::Milled { .. } => Some(Delta::Milled),
            GameEvent::CreatureDestroyed { .. } | GameEvent::PermanentSacrificed { .. } => {
                Some(Delta::LeftBattlefield)
            }
            GameEvent::TokenCreated { .. } => Some(Delta::TokenCreated),
            GameEvent::CounterAdded { .. } | GameEvent::CounterRemoved { .. } => {
                Some(Delta::CountersChanged)
            }
            GameEvent::PowerToughnessChanged { .. } => Some(Delta::PowerToughnessChanged),
            GameEvent::PermanentTapped { .. } | GameEvent::PermanentUntapped { .. } => {
                Some(Delta::TapChanged)
            }
            GameEvent::ZoneChanged { from, to, .. } => {
                if *from == Some(Zone::Battlefield) {
                    seen.insert(Delta::LeftBattlefield);
                }
                match to {
                    Zone::Exile => Some(Delta::Exiled),
                    Zone::Battlefield => Some(Delta::EnteredBattlefield),
                    _ => None,
                }
            }
            _ => None,
        };
        seen.extend(delta);
    }
    seen
}

/// What one resolution of the card showed.
#[derive(Debug, Clone, Default)]
pub struct Resolution {
    pub observed: BTreeSet<Delta>,
    pub countered: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Verdict {
    Pass,
    Fail(String),
    Look(String),
}

/// Level 2's decision. Only a resolution that missed a declared change fails;
/// the text audit is a heuristic, so its findings (and anything unjudged) are a look.
pub fn judge(
    audit: Option<String>,
    expected: &BTreeSet<Delta>,
    unjudged: &[String],
    resolutions: &[Resolution],
) -> Verdict {
    let judged: Vec<_> = resolutions.iter().filter(|r| !r.countered).collect();
    if judged.is_empty() {
        return Verdict::Look("every cast of the card was countered".into());
    }
    if !judged.iter().any(|r| expected.is_subset(&r.observed)) {
        let seen = &judged[0].observed;
        return Verdict::Fail(format!(
            "expected {expected:?} when it resolved, saw {seen:?}"
        ));
    }
    if let Some(finding) = audit {
        return Verdict::Look(format!(
            "the text audit flags the engine's reading: {finding}"
        ));
    }
    if !unjudged.is_empty() {
        return Verdict::Look(format!("not judged by the check: {}", unjudged.join("; ")));
    }
    Verdict::Pass
}
