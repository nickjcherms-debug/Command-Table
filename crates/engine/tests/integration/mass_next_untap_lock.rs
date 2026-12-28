//! "Creatures target player controls don't untap during that player's next
//! untap step." (Misstep) / "Creatures and lands target opponent controls
//! don't untap during their next untap step." (Exhaustion)
//!
//! CR 502.3 + CR 611.2a: a lock over a CLASS of permanents (not one chosen
//! object) holds through the affected player's next untap step and ends there,
//! so the permanents untap again in that player's following untap step.

use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::identifiers::ObjectId;
use engine::types::phase::Phase;
use engine::types::player::PlayerId;

const MISSTEP: &str =
    "Creatures target player controls don't untap during that player's next untap step.";
const EXHAUSTION: &str =
    "Creatures and lands target opponent controls don't untap during their next untap step.";

fn drive_to_priority(r: &mut GameRunner, phase: Phase) {
    for _ in 0..400 {
        if r.state().phase == phase
            && r.state().stack.is_empty()
            && matches!(r.state().waiting_for, WaitingFor::Priority { .. })
        {
            return;
        }
        let action = match r.state().waiting_for {
            WaitingFor::DeclareAttackers { .. } => GameAction::DeclareAttackers {
                attacks: vec![],
                bands: vec![],
            },
            WaitingFor::DeclareBlockers { .. } => GameAction::DeclareBlockers {
                assignments: vec![],
            },
            WaitingFor::Priority { .. } => GameAction::PassPriority,
            ref other => panic!("unexpected prompt {other:?} in {:?}", r.state().phase),
        };
        r.act(action).expect("walk");
    }
    panic!("never reached {phase:?}");
}

/// Run until `player`'s untap step has just happened (their upkeep).
fn to_next_untap_of(r: &mut GameRunner, player: PlayerId) {
    for _ in 0..6 {
        drive_to_priority(r, Phase::End);
        drive_to_priority(r, Phase::Upkeep);
        if r.state().active_player == player {
            return;
        }
    }
    panic!("never reached {player:?}'s untap step");
}

fn tapped(r: &GameRunner, id: ObjectId) -> bool {
    r.state().objects[&id].tapped
}

fn run(oracle: &str, name: &str, lock_land: bool) {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let spell = s
        .add_spell_to_hand_from_oracle(P0, name, false, oracle)
        .id();
    let bear = s.add_creature(P1, "Bear", 2, 2).id();
    let land = s.add_basic_land(P1, engine::types::mana::ManaColor::Green);
    let mine = s.add_creature(P0, "Mine", 1, 1).id();
    // No-rules library fillers so neither player decks while turns are walked.
    for i in 0..8 {
        s.add_card_to_library_top(P0, &format!("Filler {i}"));
        s.add_card_to_library_top(P1, &format!("Filler {i}"));
    }
    let mut r = s.build();
    for id in [bear, land, mine] {
        r.state_mut().objects.get_mut(&id).unwrap().tapped = true;
    }
    let _ = r.cast(spell).target_player(P1).resolve();

    to_next_untap_of(&mut r, P1);
    assert!(
        tapped(&r, bear),
        "{name}: the creature skips P1's next untap"
    );
    assert_eq!(
        tapped(&r, land),
        lock_land,
        "{name}: lands follow the printed class"
    );

    to_next_untap_of(&mut r, P0);
    assert!(
        !tapped(&r, mine),
        "{name}: the caster's own permanents are not locked"
    );

    to_next_untap_of(&mut r, P1);
    assert!(
        !tapped(&r, bear),
        "{name}: the lock ended at P1's next untap step (CR 502.3)"
    );
    assert!(!tapped(&r, land));
}

#[test]
fn misstep_locks_one_untap_step_of_that_player() {
    run(MISSTEP, "Misstep", false);
}

#[test]
fn exhaustion_locks_creatures_and_lands_for_one_untap_step() {
    run(EXHAUSTION, "Exhaustion", true);
}
