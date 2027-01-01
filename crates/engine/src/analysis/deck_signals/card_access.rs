//! How a card gets its controller to more cards: tutors, draw and
//! play-from-exile. Display readings for the deck-signals panel only.
//!
//! This is deliberately wider than [`super::control::is_card_draw_parts`],
//! which the AI's control and spellslinger features read and which counts
//! spell abilities alone. Here triggered and activated abilities count too, so
//! a draw engine such as Rhystic Study is not reported as zero card advantage.
//!
//! These are deck-time questions ("can this card ever…"), so every walk uses
//! [`AbilityScope::Potential`] and sees modal and "otherwise" branches.

use crate::analysis::deck_signals::ability_chain::{collect_scoped_nodes, AbilityScope};
use crate::analysis::deck_signals::control::is_card_draw_parts;
use crate::types::ability::{
    AbilityCost, AbilityDefinition, AbilityKind, CastingPermission, Effect, QuantityExpr,
    TargetFilter, TriggerDefinition, TypeFilter,
};
use crate::types::card::CardFace;
use crate::types::card_type::CoreType;
use crate::types::triggers::TriggerMode;
use crate::types::zones::Zone;

/// Where a library search leaves the card it finds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TutorDestination {
    /// Entomb shape: the found card goes to the graveyard.
    Graveyard,
    /// Hand, battlefield, top of the library: anywhere else.
    Elsewhere,
}

/// Whether an ability can be used again by the same permanent.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Reuse {
    Once,
    Repeatable,
}

/// The card's tutor ability, if it has one. CR 701.23a: a tutor searches its
/// controller's own library. A search that can find only lands is mana fixing,
/// read by [`super::mana_ramp`], so it is not a tutor here. A card with both
/// destinations reads as [`TutorDestination::Elsewhere`].
pub fn tutor_destination(face: &CardFace) -> Option<TutorDestination> {
    let found: Vec<TutorDestination> = all_abilities(face)
        .filter_map(ability_tutor_destination)
        .collect();
    if found.contains(&TutorDestination::Elsewhere) {
        Some(TutorDestination::Elsewhere)
    } else {
        found.first().copied()
    }
}

/// Draws its controller cards once: a draw spell, an enters or leaves trigger
/// on the card itself, or an ability that uses the card up. Disjoint from
/// [`is_repeatable_draw`]. Lands are left out.
pub fn is_one_time_draw(face: &CardFace) -> bool {
    !is_land(face)
        && !is_repeatable_draw(face)
        && (is_card_draw_parts(&face.abilities)
            || reusable_abilities(face).any(|(ability, _)| draws_for_controller(ability)))
}

/// Draws its controller cards again and again from the battlefield (Rhystic
/// Study, Phyrexian Arena, The One Ring).
pub fn is_repeatable_draw(face: &CardFace) -> bool {
    is_permanent(face)
        && reusable_abilities(face)
            .any(|(ability, reuse)| reuse == Reuse::Repeatable && draws_for_controller(ability))
}

/// Exiles cards from the top of its controller's library and lets them be
/// played from there. CR 121.1: that is not drawing, so it has its own reading.
pub fn is_play_from_exile(face: &CardFace) -> bool {
    all_abilities(face).any(|ability| {
        let nodes = collect_scoped_nodes(ability, AbilityScope::Potential);
        nodes.iter().any(|node| {
            matches!(
                &*node.effect,
                Effect::ExileTop {
                    player: TargetFilter::Controller,
                    ..
                }
            )
        }) && nodes.iter().any(|node| {
            matches!(
                &*node.effect,
                Effect::CastFromZone { .. }
                    | Effect::GrantCastingPermission {
                        permission: CastingPermission::PlayFromExile { .. },
                        ..
                    }
            )
        })
    })
}

fn is_land(face: &CardFace) -> bool {
    face.card_type.core_types.contains(&CoreType::Land)
}

fn is_permanent(face: &CardFace) -> bool {
    !face
        .card_type
        .core_types
        .iter()
        .any(|core_type| matches!(core_type, CoreType::Instant | CoreType::Sorcery))
}

/// Every ability on the face: its own, plus what its triggers execute.
fn all_abilities(face: &CardFace) -> impl Iterator<Item = &AbilityDefinition> {
    face.abilities.iter().chain(
        face.triggers
            .iter()
            .filter_map(|trigger| trigger.execute.as_deref()),
    )
}

/// The face's triggered abilities and battlefield activated abilities, each
/// with whether the permanent can use it again. Cycling and other abilities
/// activated from another zone are left out.
fn reusable_abilities(face: &CardFace) -> impl Iterator<Item = (&AbilityDefinition, Reuse)> {
    let triggered = face
        .triggers
        .iter()
        .filter_map(|trigger| Some((trigger.execute.as_deref()?, trigger_reuse(trigger))));
    let activated = face
        .abilities
        .iter()
        .filter(|ability| {
            ability.kind == AbilityKind::Activated
                && matches!(ability.activation_zone, None | Some(Zone::Battlefield))
        })
        .map(|ability| {
            let used_up = ability.cost.as_ref().is_some_and(cost_uses_up_source);
            let reuse = if used_up {
                Reuse::Once
            } else {
                Reuse::Repeatable
            };
            (ability, reuse)
        });
    triggered.chain(activated)
}

/// Whether paying the cost removes the card itself. Adds sacrificing or exiling
/// the card (Mind Stone) to [`AbilityCost::consumes_source`], which reads only
/// discarding it because the client's confirmation prompt depends on that.
fn cost_uses_up_source(cost: &AbilityCost) -> bool {
    match cost {
        AbilityCost::Sacrifice(sacrifice) => sacrifice.target == TargetFilter::SelfRef,
        AbilityCost::Exile {
            filter: Some(TargetFilter::SelfRef),
            ..
        } => true,
        AbilityCost::Composite { costs } => costs.iter().any(cost_uses_up_source),
        other => other.consumes_source(),
    }
}

/// CR 603.6: a zone-change trigger that watches its own source (enters, dies)
/// happens once for that permanent. Every other trigger can happen again.
fn trigger_reuse(trigger: &TriggerDefinition) -> Reuse {
    let watches_itself = matches!(trigger.valid_card, Some(TargetFilter::SelfRef));
    let zone_change = matches!(
        trigger.mode,
        TriggerMode::ChangesZone | TriggerMode::LeavesBattlefield
    );
    if watches_itself && zone_change {
        Reuse::Once
    } else {
        Reuse::Repeatable
    }
}

fn draws_for_controller(ability: &AbilityDefinition) -> bool {
    collect_scoped_nodes(ability, AbilityScope::Potential)
        .iter()
        .any(|node| match &*node.effect {
            Effect::Draw { count, target } => {
                matches!(target, TargetFilter::Controller)
                    && !matches!(count, QuantityExpr::Fixed { value: 0 })
            }
            _ => false,
        })
}

fn ability_tutor_destination(ability: &AbilityDefinition) -> Option<TutorDestination> {
    let nodes = collect_scoped_nodes(ability, AbilityScope::Potential);
    let searches = nodes.iter().any(|node| match &*node.effect {
        Effect::SearchLibrary {
            source_zones,
            filter,
            target_player,
            ..
        } => {
            source_zones.contains(&Zone::Library)
                && matches!(target_player, None | Some(TargetFilter::Controller))
                && !finds_only_lands(filter)
        }
        _ => false,
    });
    if !searches {
        return None;
    }
    let to_graveyard = nodes.iter().any(|node| {
        matches!(
            &*node.effect,
            Effect::ChangeZone {
                origin: Some(Zone::Library),
                destination: Zone::Graveyard,
                ..
            }
        )
    });
    Some(if to_graveyard {
        TutorDestination::Graveyard
    } else {
        TutorDestination::Elsewhere
    })
}

/// True when nothing but a land can match. "A creature or land card" can find a
/// creature, so it is still a tutor.
fn finds_only_lands(filter: &TargetFilter) -> bool {
    match filter {
        TargetFilter::Typed(typed) => typed.type_filters.iter().any(type_is_only_land),
        TargetFilter::Or { filters } => !filters.is_empty() && filters.iter().all(finds_only_lands),
        TargetFilter::And { filters } => filters.iter().any(finds_only_lands),
        _ => false,
    }
}

fn type_is_only_land(filter: &TypeFilter) -> bool {
    match filter {
        TypeFilter::Land => true,
        TypeFilter::AnyOf(inner) => !inner.is_empty() && inner.iter().all(type_is_only_land),
        _ => false,
    }
}
