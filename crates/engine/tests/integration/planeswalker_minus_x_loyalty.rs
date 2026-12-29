//! Ugin, the Spirit Dragon: "[−X]: Exile each permanent with mana value X or
//! less that's one or more colors."
//!
//! CR 606.4 + CR 107.3: the controller announces X and removes X loyalty
//! counters as the cost; CR 606.3: it is a loyalty ability, so after it no
//! other loyalty ability of Ugin may be activated that turn.

use engine::game::object_reads::Reader;
use engine::game::scenario::{GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::counter::CounterType;
use engine::types::game_state::{CastPaymentMode, WaitingFor};
use engine::types::mana::{ManaCost, ManaCostShard};
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const UGIN: &str = "[+2]: Ugin deals 3 damage to any target.\n[−X]: Exile each permanent with mana value X or less that's one or more colors.\n[−10]: You gain 7 life, draw seven cards, then put up to seven permanent cards from your hand onto the battlefield.";

#[test]
fn ugin_minus_x_pays_x_loyalty_and_is_the_turns_loyalty_activation() {
    let mut s = GameScenario::new();
    s.at_phase(Phase::PreCombatMain);
    let ugin = s
        .add_planeswalker_from_oracle(P0, "Ugin, the Spirit Dragon", "Ugin", 7, UGIN)
        .id();
    let small = {
        let mut b = s.add_creature(P1, "Small Red", 2, 2);
        b.with_mana_cost(ManaCost::Cost {
            shards: vec![ManaCostShard::Red],
            generic: 1,
        });
        b.id()
    };
    let big = {
        let mut b = s.add_creature(P1, "Big Red", 5, 5);
        b.with_mana_cost(ManaCost::Cost {
            shards: vec![ManaCostShard::Red],
            generic: 4,
        });
        b.id()
    };
    let mut r = s.build();
    r.act(GameAction::ActivateAbility {
        source_id: ugin,
        ability_index: 1,
        payment_mode: CastPaymentMode::Auto,
    })
    .expect("activate −X");
    assert!(
        matches!(
            r.state().waiting_for,
            WaitingFor::ChooseXValue { player: P0, .. }
        ),
        "X is announced: {:?}",
        r.state().waiting_for
    );
    r.act(GameAction::ChooseX { value: 3 }).expect("X = 3");
    for _ in 0..10 {
        if r.state().stack.is_empty()
            && matches!(r.state().waiting_for, WaitingFor::Priority { .. })
        {
            break;
        }
        r.act(GameAction::PassPriority).expect("pass");
    }
    let loyalty = r.state().objects[&ugin]
        .counters(Reader::Outside)
        .get(&CounterType::Loyalty)
        .copied()
        .unwrap_or(0);
    assert_eq!(loyalty, 4, "X loyalty was removed as the cost");
    assert_eq!(
        r.state().objects[&small].zone,
        Zone::Exile,
        "mana value 2 ≤ 3"
    );
    assert_eq!(
        r.state().objects[&big].zone,
        Zone::Battlefield,
        "mana value 5 > 3"
    );
    assert!(
        r.act(GameAction::ActivateAbility {
            source_id: ugin,
            ability_index: 0,
            payment_mode: CastPaymentMode::Auto,
        })
        .is_err(),
        "CR 606.3: one loyalty ability per planeswalker per turn"
    );
}
