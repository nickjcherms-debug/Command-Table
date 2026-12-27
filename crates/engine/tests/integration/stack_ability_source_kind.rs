//! Runtime test for a stack-ability target narrowed by the kind of its source
//! (CR 113.7: the source of an ability is the object that generated it).
//!
//! Rust: "Counter target activated ability from an artifact source."
//! With an artifact's and a creature's activated abilities both on the stack,
//! only the artifact's is a legal target (CR 601.2c), and countering it leaves
//! the creature's to resolve. Before the fix the source kind was dropped, so
//! the creature's ability was a legal target too.

use engine::game::scenario::{GameScenario, P0};
use engine::types::ability::TargetRef;
use engine::types::actions::GameAction;
use engine::types::game_state::{CastPaymentMode, WaitingFor};
use engine::types::identifiers::ObjectId;
use engine::types::phase::Phase;

const RUST: &str =
    "Counter target activated ability from an artifact source. (Mana abilities can't be targeted.)";
const TAP_GAIN: &str = "{T}: You gain 1 life.";

#[test]
fn rust_targets_only_an_ability_from_an_artifact_source() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let gizmo = s.add_artifact_from_oracle(P0, "Gizmo", TAP_GAIN).id();
    let healer = s
        .add_creature_from_oracle(P0, "Healer", 1, 1, TAP_GAIN)
        .id();
    let rust = s.add_spell_to_hand_from_oracle(P0, "Rust", true, RUST).id();
    let mut runner = s.build();
    for source_id in [gizmo, healer] {
        runner
            .act(GameAction::ActivateAbility {
                source_id,
                ability_index: 0,
                payment_mode: CastPaymentMode::Auto,
            })
            .expect("activate");
    }
    let entry_of = |src: ObjectId, r: &engine::game::scenario::GameRunner| {
        r.state()
            .stack
            .iter()
            .find(|e| e.source_id == src)
            .expect("ability on stack")
            .id
    };
    let (gizmo_ability, healer_ability) = (entry_of(gizmo, &runner), entry_of(healer, &runner));

    let card_id = runner.state().objects[&rust].card_id;
    runner
        .act(GameAction::CastSpell {
            object_id: rust,
            card_id,
            targets: vec![],
            payment_mode: CastPaymentMode::Auto,
        })
        .expect("cast Rust");
    // With one legal target the engine chooses it without a prompt (CR 601.2c).
    // A target prompt here means the creature's ability was offered too.
    if let WaitingFor::TargetSelection { target_slots, .. } = runner.state().waiting_for.clone() {
        panic!(
            "only one ability is legal, got a prompt: {:?}",
            target_slots[0].legal_targets
        );
    }
    let rust_entry = runner
        .state()
        .stack
        .iter()
        .find(|e| e.id == rust || e.source_id == rust)
        .expect("Rust on the stack");
    let chosen: Vec<TargetRef> = rust_entry
        .ability()
        .map(|a| a.targets.clone())
        .unwrap_or_default();
    assert_eq!(
        chosen,
        vec![TargetRef::Object(gizmo_ability)],
        "Rust targets the artifact's ability"
    );
    let _ = healer_ability;

    let life = |r: &engine::game::scenario::GameRunner| r.state().players[0].life;
    let before = life(&runner);
    while !runner.state().stack.is_empty() {
        runner.act(GameAction::PassPriority).expect("pass");
    }
    assert_eq!(
        life(&runner) - before,
        1,
        "only the creature's ability resolves"
    );
}
