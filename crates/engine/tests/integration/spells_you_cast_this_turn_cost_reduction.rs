//! CR 611.2a + CR 601.2f: a resolving "[type] spells you cast this turn cost
//! {N} less to cast" reduces only spells of that type, for the rest of the turn.
//!
//! Urza, Planeswalker's +2 (verbatim): "Artifact, instant, and sorcery spells
//! you cast this turn cost {2} less to cast. You gain 2 life."
//!
//! Revert map: before the fix the "this turn" infix kept the type words from
//! the spell-filter parse, so the reducer cut the cost of EVERY spell; the
//! creature below became castable for {1}.

use engine::game::scenario::{GameRunner, GameScenario, P0};
use engine::types::ability::{AbilityKind, Effect};
use engine::types::actions::GameAction;
use engine::types::game_state::CastPaymentMode;
use engine::types::identifiers::ObjectId;
use engine::types::mana::{ManaCost, ManaType, ManaUnit};
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const URZA: &str = "You may activate the loyalty abilities of Urza twice each turn rather than only once.\n\
     [+2]: Artifact, instant, and sorcery spells you cast this turn cost {2} less to cast. You gain 2 life.\n\
     [+1]: Draw two cards, then discard a card.";

struct Board {
    runner: GameRunner,
    urza: ObjectId,
    relic: ObjectId,
    bear: ObjectId,
}

fn setup() -> Board {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let urza = scenario
        .add_planeswalker_from_oracle(P0, "Urza, Planeswalker", "Urza", 7, URZA)
        .id();
    let relic = scenario
        .add_artifact_to_hand_from_oracle(P0, "Three-Mana Relic", "")
        .with_mana_cost(ManaCost::generic(3))
        .id();
    let bear = scenario
        .add_creature_to_hand_from_oracle(P0, "Three-Mana Bear", 3, 3, "")
        .with_mana_cost(ManaCost::generic(3))
        .id();
    let mut runner = scenario.build();
    runner.state_mut().add_mana_to_pool(
        P0,
        ManaUnit::new(ManaType::Colorless, ObjectId(0), false, vec![]),
    );
    Board {
        runner,
        urza,
        relic,
        bear,
    }
}

fn activate_plus_two(board: &mut Board) {
    let index = board.runner.state().objects[&board.urza]
        .abilities
        .iter()
        .position(|a| {
            a.kind == AbilityKind::Activated
                && matches!(a.effect.as_ref(), Effect::GenericEffect { .. })
        })
        .expect("Urza exposes the +2");
    board.runner.activate(board.urza, index).resolve();
}

/// Try to cast `spell` paying from the one floating colorless mana.
fn try_cast(board: &mut Board, spell: ObjectId) -> bool {
    let card_id = board.runner.state().objects[&spell].card_id;
    let cast = board.runner.act(GameAction::CastSpell {
        object_id: spell,
        card_id,
        targets: vec![],
        payment_mode: CastPaymentMode::Auto,
    });
    cast.is_ok() && board.runner.state().objects[&spell].zone == Zone::Stack
}

#[test]
fn reduction_applies_to_the_named_types() {
    let mut board = setup();
    activate_plus_two(&mut board);
    let relic = board.relic;
    assert!(
        try_cast(&mut board, relic),
        "a {{3}} artifact costs {{1}} after Urza's +2"
    );
}

#[test]
fn reduction_does_not_apply_to_other_spells() {
    let mut board = setup();
    activate_plus_two(&mut board);
    let bear = board.bear;
    assert!(
        !try_cast(&mut board, bear),
        "a creature spell is not an artifact, instant or sorcery: still {{3}}"
    );
    assert_eq!(board.runner.state().objects[&bear].zone, Zone::Hand);
}
