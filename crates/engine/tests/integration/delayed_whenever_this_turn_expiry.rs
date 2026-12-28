//! Vizkopa Guildmage: "{1}{W}{B}: Whenever you gain life this turn, each
//! opponent loses that much life."
//!
//! CR 603.7b + CR 514.2: a "whenever … this turn" delayed trigger fires for each
//! matching event in the turn it was created and is gone after that turn's
//! cleanup — a life gain on a later turn drains nothing.

use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::identifiers::ObjectId;
use engine::types::mana::{ManaType, ManaUnit};
use engine::types::phase::Phase;
use engine::types::player::PlayerId;

const VIZKOPA_GUILDMAGE: &str = "{1}{W}{B}: Target creature gains lifelink until end of turn.\n{1}{W}{B}: Whenever you gain life this turn, each opponent loses that much life.";
const REVITALIZE: &str = "You gain 3 life.\nDraw a card.";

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

fn to_next_main_of(r: &mut GameRunner, player: PlayerId) {
    for _ in 0..6 {
        drive_to_priority(r, Phase::End);
        drive_to_priority(r, Phase::PreCombatMain);
        if r.state().active_player == player {
            return;
        }
    }
    panic!("never reached {player:?}'s main phase");
}

fn mana() -> Vec<ManaUnit> {
    [ManaType::White, ManaType::Black, ManaType::Colorless]
        .into_iter()
        .enumerate()
        .map(|(i, kind)| ManaUnit::new(kind, ObjectId(9900 + i as u64), false, vec![]))
        .collect()
}

fn gain(r: &mut GameRunner, spell: ObjectId) {
    let _ = r.cast(spell).resolve();
    drive_to_priority(r, r.state().phase);
}

#[test]
fn guildmage_drain_lasts_only_the_turn_it_was_made() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let mage = s
        .add_creature(P0, "Vizkopa Guildmage", 2, 2)
        .from_oracle_text(VIZKOPA_GUILDMAGE)
        .id();
    let first = s
        .add_spell_to_hand_from_oracle(P0, "Revitalize", false, REVITALIZE)
        .id();
    let later = s
        .add_spell_to_hand_from_oracle(P0, "Revitalize", false, REVITALIZE)
        .id();
    for i in 0..8 {
        s.add_card_to_library_top(P0, &format!("Filler {i}"));
        s.add_card_to_library_top(P1, &format!("Filler {i}"));
    }
    s.with_mana_pool(P0, mana());
    let mut r = s.build();
    let _ = r.activate(mage, 1).resolve();
    drive_to_priority(&mut r, Phase::PreCombatMain);

    let opp = r.state().players[1].life;
    gain(&mut r, first);
    assert_eq!(
        r.state().players[1].life,
        opp - 3,
        "this turn's gain drains"
    );

    to_next_main_of(&mut r, P1);
    to_next_main_of(&mut r, P0);
    let opp = r.state().players[1].life;
    gain(&mut r, later);
    assert_eq!(
        r.state().players[1].life,
        opp,
        "the delayed trigger ended with its turn (CR 603.7b)"
    );
}
