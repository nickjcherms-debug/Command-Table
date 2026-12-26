//! Lich-Knights' Conquest — "Return that many creature cards from your
//! graveyard to the battlefield."
//!
//! Verbatim Oracle:
//!   Sacrifice any number of artifacts, enchantments, and/or tokens. Return
//!   that many creature cards from your graveyard to the battlefield.
//!
//! CR 608.2c: "that many" is the number of permanents the sacrifice moved.
//! CR 701.21a: only the caster's own permanents can be sacrificed.
//! CR 609.3: with fewer creature cards than that, it returns as many as it can.
//!
//! Before the fix "that many creature cards" read "that" as an anaphor for the
//! sacrificed permanents, so the return looked for them, found no creature
//! card, and nothing came back.

use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::{CastPaymentMode, WaitingFor};
use engine::types::identifiers::ObjectId;
use engine::types::mana::{ManaCost, ManaCostShard, ManaType, ManaUnit};
use engine::types::phase::Phase;
use engine::types::zones::Zone;

const CONQUEST: &str = "Sacrifice any number of artifacts, enchantments, and/or tokens. Return that many creature cards from your graveyard to the battlefield.";

struct Board {
    runner: GameRunner,
    conquest: ObjectId,
    fodder: Vec<ObjectId>,
    opponent_artifact: ObjectId,
    creature_cards: Vec<ObjectId>,
    land_card: ObjectId,
}

fn setup(creature_cards: usize) -> Board {
    let mut scenario = GameScenario::new();
    scenario.at_phase(Phase::PreCombatMain);
    let conquest = scenario
        .add_spell_to_hand_from_oracle(P0, "Lich-Knights' Conquest", false, CONQUEST)
        .with_mana_cost(ManaCost::Cost {
            shards: vec![ManaCostShard::Black],
            generic: 4,
        })
        .id();
    let artifact_a = scenario
        .add_artifact_from_oracle(P0, "Fodder Relic A", "")
        .id();
    let artifact_b = scenario
        .add_artifact_from_oracle(P0, "Fodder Relic B", "")
        .id();
    let token = scenario.add_creature(P0, "Fodder Token", 1, 1).id();
    let opponent_artifact = scenario
        .add_artifact_from_oracle(P1, "Opposing Relic", "")
        .id();
    let creature_cards = (0..creature_cards)
        .map(|i| {
            scenario
                .add_creature_to_graveyard(P0, &format!("Buried Knight {i}"), 2, 2)
                .id()
        })
        .collect();
    let land_card = scenario.add_land_to_graveyard(P0, "Buried Land").id();
    let mut runner = scenario.build();
    runner.state_mut().objects.get_mut(&token).unwrap().is_token = true;
    for color in [
        ManaType::Black,
        ManaType::Colorless,
        ManaType::Colorless,
        ManaType::Colorless,
        ManaType::Colorless,
    ] {
        runner
            .state_mut()
            .add_mana_to_pool(P0, ManaUnit::new(color, ObjectId(0), false, vec![]));
    }
    Board {
        runner,
        conquest,
        fodder: vec![artifact_a, artifact_b, token],
        opponent_artifact,
        creature_cards,
        land_card,
    }
}

/// Cast the Conquest, sacrifice `sacrifice`, and pick `returns` among the
/// offered creature cards. Returns every option set the player was offered.
fn cast(board: &mut Board, sacrifice: &[ObjectId], returns: &[ObjectId]) -> Vec<Vec<ObjectId>> {
    let card_id = board.runner.state().objects[&board.conquest].card_id;
    board
        .runner
        .act(GameAction::CastSpell {
            object_id: board.conquest,
            card_id,
            targets: vec![],
            payment_mode: CastPaymentMode::Auto,
        })
        .expect("cast Lich-Knights' Conquest");
    let mut offered = Vec::new();
    let mut sacrificed = false;
    for _ in 0..20 {
        let waiting = board.runner.state().waiting_for.clone();
        if let WaitingFor::Priority { .. } = waiting {
            if board.runner.state().stack.is_empty() {
                break;
            }
            board.runner.act(GameAction::PassPriority).expect("pass");
            continue;
        }
        let options = waiting_options(&waiting)
            .unwrap_or_else(|| panic!("unexpected waiting state: {waiting:?}"));
        offered.push(options.clone());
        let pick: Vec<ObjectId> = if !sacrificed {
            sacrificed = true;
            sacrifice.to_vec()
        } else {
            returns.to_vec()
        };
        board
            .runner
            .act(GameAction::SelectCards { cards: pick })
            .expect("select cards");
    }
    offered
}

/// The selectable object ids of a card-choice prompt.
fn waiting_options(waiting: &WaitingFor) -> Option<Vec<ObjectId>> {
    let json = serde_json::to_value(waiting).ok()?;
    let data = json.get("data")?;
    let ids = ["cards", "options", "choices", "valid_cards", "candidates"]
        .iter()
        .find_map(|key| data.get(*key))?;
    serde_json::from_value(ids.clone()).ok()
}

#[test]
fn returns_as_many_creature_cards_as_permanents_sacrificed() {
    let mut board = setup(4);
    let fodder = board.fodder.clone();
    let picks = board.creature_cards[..3].to_vec();
    let offered = cast(&mut board, &fodder, &picks);

    assert!(
        !offered[0].contains(&board.opponent_artifact),
        "CR 701.21a: an opponent's artifact cannot be sacrificed"
    );
    let returnable = offered.last().unwrap();
    assert!(
        !returnable.contains(&board.land_card),
        "only creature cards may be returned"
    );
    assert!(
        !returnable.contains(&board.fodder[2]),
        "CR 111.6 + CR 111.8: the sacrificed token is not a creature card"
    );
    for id in &picks {
        assert_eq!(board.runner.state().objects[id].zone, Zone::Battlefield);
    }
    assert_eq!(
        board.runner.state().objects[&board.creature_cards[3]].zone,
        Zone::Graveyard,
        "exactly that many (3) come back"
    );
    assert_eq!(
        board.runner.state().objects[&board.land_card].zone,
        Zone::Graveyard
    );
}

#[test]
fn returns_what_exists_when_fewer_creature_cards_than_sacrifices() {
    let mut board = setup(1);
    let fodder = board.fodder.clone();
    let only = board.creature_cards.clone();
    cast(&mut board, &fodder, &only);
    assert_eq!(
        board.runner.state().objects[&only[0]].zone,
        Zone::Battlefield,
        "CR 609.3: the one creature card returns"
    );
}
