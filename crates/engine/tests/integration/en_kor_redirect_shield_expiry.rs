//! "{0}: The next 1 damage that would be dealt to this creature this turn is
//! dealt to target creature you control instead." (Spirit En-Kor; the En-Kor
//! cycle, Zhalfirin Crusader, Razia, Carom, Jade Monolith, Beacon of Destiny and
//! Soltari Guerrillas create the same one-turn redirection shield.)
//! CR 614.9 + CR 615.3: the shield lasts until the end of the turn.

use engine::game::scenario::{GameScenario, P0};
use engine::types::ability::{RestrictionExpiry, ShieldKind};
use engine::types::phase::Phase;

const EN_KOR: &str = "{0}: The next 1 damage that would be dealt to this creature this turn is dealt to target creature you control instead.";

fn redirection_shields(r: &engine::game::scenario::GameRunner) -> Vec<Option<RestrictionExpiry>> {
    r.state()
        .objects
        .values()
        .flat_map(|o| o.replacement_definitions.iter_unchecked())
        .filter(|d| matches!(d.shield_kind, ShieldKind::Redirection { .. }))
        .map(|d| d.expiry.clone())
        .collect()
}

#[test]
fn en_kor_redirection_shield_ends_with_the_turn() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let en_kor = s
        .add_creature(P0, "Spirit En-Kor", 2, 1)
        .from_oracle_text(EN_KOR)
        .id();
    let other = s.add_creature(P0, "Bear", 2, 2).id();
    let mut r = s.build();
    let _ = r.activate(en_kor, 0).target_object(other).resolve();
    r.advance_until_stack_empty();
    assert_eq!(
        redirection_shields(&r),
        vec![Some(RestrictionExpiry::EndOfTurn)],
        "the shield is stamped to end with the turn"
    );
    let turn = r.state().turn_number;
    r.advance_to_combat();
    r.declare_attackers(&[]).expect("no attack");
    r.advance_to_phase(Phase::Upkeep);
    assert_eq!(r.state().turn_number, turn + 1, "reached the next turn");
    assert!(redirection_shields(&r).is_empty(), "gone next turn");
}
