//! Instants and sorceries.

use engine::game::casting::can_cast_object_now;
use engine::game::object_reads::Reader;
use engine::game::scenario::{GameRunner, GameScenario, P0, P1};
use engine::types::actions::GameAction;
use engine::types::game_state::WaitingFor;
use engine::types::identifiers::ObjectId;
use engine::types::keywords::Keyword;
use engine::types::mana::{ManaColor, ManaCost, ManaType};
use engine::types::phase::Phase;
use engine::types::player::PlayerId;
use engine::types::zones::Zone;

use super::*;

fn pool(r: &GameRunner, player: PlayerId, kind: ManaType) -> usize {
    r.state().players[player.0 as usize]
        .mana_pool
        .count_color(kind)
}

// ---- Mana Drain ----

/// P1's three-mana instant is on the stack during `phase` of P0's turn, and P0
/// answers it with Mana Drain.
fn drained_during(phase: Phase) -> GameRunner {
    let mut s = table(2, phase);
    let bait = s
        .add_spell_to_hand(P1, "Three-Mana Instant", true)
        .with_mana_cost(ManaCost::generic(3))
        .id();
    s.with_mana_pool(P1, mana(ManaType::Colorless, 3));
    let drain = s
        .add_spell_to_hand_from_oracle(P0, "Mana Drain", true, oracle::MANA_DRAIN)
        .with_mana_cost(ManaCost::zero())
        .id();
    let mut r = s.build();
    pass(&mut r);
    announce(&mut r, bait);
    pass(&mut r);
    r.cast(drain).target_object(bait).resolve();
    assert_eq!(zone(&r, bait), Zone::Graveyard, "reach: countered");
    r
}

/// CR 505.1: "main phase" names the precombat and the postcombat main phase, so
/// a spell countered in P0's combat pays out in P0's postcombat main phase.
#[test]
fn mana_drain_pays_out_in_the_postcombat_main_phase() {
    let mut r = drained_during(Phase::BeginCombat);
    let turn = r.state().turn_number;
    pass_until(&mut r, |r| {
        r.state().phase == Phase::PostCombatMain && r.state().stack.is_empty()
    });
    assert_eq!(r.state().turn_number, turn);
    assert_eq!(pool(&r, P0, ManaType::Colorless), 3);
}

/// CR 603.7b: the delayed trigger fires once, at the next main phase only, and
/// only in its controller's turn.
#[test]
fn mana_drain_in_the_end_step_waits_for_its_controllers_precombat_main() {
    let mut r = drained_during(Phase::End);
    pass_until(&mut r, |r| {
        r.state().active_player == P1 && r.state().phase == Phase::PreCombatMain
    });
    assert_eq!(pool(&r, P0, ManaType::Colorless), 0, "not in P1's turn");
    pass_until(&mut r, |r| {
        r.state().active_player == P0
            && r.state().phase == Phase::PreCombatMain
            && r.state().stack.is_empty()
    });
    assert_eq!(pool(&r, P0, ManaType::Colorless), 3);
    pass_until(&mut r, |r| r.state().phase == Phase::PostCombatMain);
    assert_eq!(pool(&r, P0, ManaType::Colorless), 0, "it fires only once");
}

// ---- Mindbreak Trap ----

/// CR 118.9: the alternative cost needs one opponent who cast three spells; three
/// spells spread over two opponents do not satisfy "an opponent cast three".
#[test]
fn mindbreak_trap_is_free_only_after_one_opponent_cast_three_spells() {
    for (by_p1, by_p2, free) in [(2, 1, false), (3, 0, true), (1, 3, true)] {
        let mut s = table(3, Phase::PreCombatMain);
        let first: Vec<_> = (0..by_p1)
            .map(|i| zero(&mut s, P1, &format!("P1 Spell {i}")))
            .collect();
        let second: Vec<_> = (0..by_p2)
            .map(|i| zero(&mut s, P2, &format!("P2 Spell {i}")))
            .collect();
        let trap = s
            .add_spell_to_hand_from_oracle(P0, "Mindbreak Trap", true, oracle::MINDBREAK_TRAP)
            .with_mana_cost(ManaCost::generic(4))
            .id();
        let mut r = s.build();
        pass(&mut r);
        for &spell in &first {
            announce(&mut r, spell);
        }
        pass(&mut r);
        for &spell in &second {
            announce(&mut r, spell);
        }
        pass(&mut r);
        if second.is_empty() {
            assert!(matches!(
                r.state().waiting_for,
                WaitingFor::Priority { player } if player == P0
            ));
        } else {
            assert_eq!(r.state().priority_player, P0);
        }
        assert_eq!(r.state().stack.len(), by_p1 + by_p2, "reach: all cast");
        assert_eq!(
            can_cast_object_now(r.state(), P0, trap),
            free,
            "{by_p1} + {by_p2}"
        );
        if free {
            let all: Vec<_> = first.iter().chain(&second).copied().collect();
            r.cast(trap)
                .accept_optional()
                .target_objects(&all)
                .resolve();
            for spell in all {
                assert_eq!(zone(&r, spell), Zone::Exile, "any number of target spells");
            }
        }
    }
}

// ---- Finale of Devastation ----

/// The search offers both zones and only creature cards with mana value X or less;
/// at X = 10 the creatures you control get +10/+10 and haste.
#[test]
fn finale_of_devastation_searches_both_zones_and_pumps_at_ten() {
    for x in [3, 10] {
        let mut s = table(2, Phase::PreCombatMain);
        s.with_mana_pool(P0, mana(ManaType::Green, 20));
        let in_graveyard = s
            .add_creature_to_graveyard(P0, "Buried Three", 3, 3)
            .with_mana_cost(ManaCost::generic(3))
            .id();
        let in_library = s
            .add_creature_to_library_top(P0, "Library Two", 2, 2)
            .with_mana_cost(ManaCost::generic(2))
            .id();
        let too_big = s
            .add_creature_to_library_top(P0, "Library Eleven", 9, 9)
            .with_mana_cost(ManaCost::generic(11))
            .id();
        let bear = s.add_creature(P0, "Bear", 2, 2).id();
        let finale = s
            .add_spell_to_hand_from_oracle(
                P0,
                "Finale of Devastation",
                false,
                oracle::FINALE_OF_DEVASTATION,
            )
            .with_mana_cost(ManaCost::Cost {
                shards: vec![engine::types::mana::ManaCostShard::X],
                generic: 0,
            })
            .id();
        let mut r = s.build();
        r.cast(finale).x(x).resolve();
        let WaitingFor::SearchChoice { cards, .. } = &r.state().waiting_for else {
            panic!("expected the search, got {:?}", r.state().waiting_for);
        };
        assert!(cards.contains(&in_graveyard) && cards.contains(&in_library));
        assert!(!cards.contains(&too_big));
        r.act(GameAction::SelectCards {
            cards: vec![in_graveyard],
        })
        .expect("choose the graveyard card");
        r.advance_until_stack_empty();
        assert_eq!(zone(&r, in_graveyard), Zone::Battlefield);
        let bear = &r.state().objects[&bear];
        let pumped = x == 10;
        assert_eq!(
            bear.power(Reader::Outside),
            Some(if pumped { 12 } else { 2 })
        );
        assert_eq!(bear.has_keyword(&Keyword::Haste), pumped);
    }
}

// ---- Not Dead After All ----

/// The creature returns tapped under its OWNER's control, and a Wicked Role
/// attached to it gives it +1/+1 and costs each opponent 1 life when it goes to
/// the graveyard.
#[test]
fn not_dead_after_all_returns_the_creature_tapped_with_a_wicked_role() {
    let mut s = table(2, Phase::PreCombatMain);
    let bear = s.add_creature(P0, "Bear", 2, 2).id();
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Not Dead After All", true, oracle::NOT_DEAD_AFTER_ALL)
        .with_mana_cost(ManaCost::zero())
        .id();
    let murder = s
        .add_spell_to_hand_from_oracle(P0, "Murder", true, "Destroy target creature.")
        .with_mana_cost(ManaCost::zero())
        .id();
    let again = s
        .add_spell_to_hand_from_oracle(P0, "Murder", true, "Destroy target creature.")
        .with_mana_cost(ManaCost::zero())
        .id();
    let mut r = s.build();
    r.cast(spell).target_object(bear).resolve();
    r.cast(murder).target_object(bear).resolve();
    r.advance_until_stack_empty();
    let returned = &r.state().objects[&bear];
    assert_eq!(returned.zone, Zone::Battlefield);
    assert!(returned.tapped);
    assert_eq!(
        (
            returned.power(Reader::Outside),
            returned.toughness(Reader::Outside)
        ),
        (Some(3), Some(3))
    );
    assert_eq!(returned.attachments.len(), 1, "one Wicked Role attached");
    let role = returned.attachments[0];
    assert_eq!(r.state().objects[&role].name, "Wicked Role");
    let life = r.life(P1);
    r.cast(again).target_object(bear).resolve();
    r.advance_until_stack_empty();
    assert_eq!(zone(&r, bear), Zone::Graveyard, "only the first death");
    assert_eq!(r.life(P1), life - 1, "the Role's graveyard trigger");
}

// ---- Full Throttle ----

/// CR 500.8: two more combats follow the main phase, and every combat this turn
/// untaps all creatures that attacked this turn (the turn's own combat comes
/// after both). Next turn's combat untaps nothing.
#[test]
fn full_throttle_adds_two_combats_and_untaps_attackers_each_combat() {
    let mut s = table(2, Phase::PreCombatMain);
    let attacker = s.add_creature(P0, "Attacker", 2, 2).id();
    let idle = s.add_creature(P0, "Idle", 1, 1).id();
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Full Throttle", false, oracle::FULL_THROTTLE)
        .with_mana_cost(ManaCost::zero())
        .id();
    let mut r = s.build();
    r.state_mut().objects.get_mut(&idle).expect("idle").tapped = true;
    r.cast(spell).resolve();
    let life = r.life(P1);
    for combat in 1..=3 {
        pass_until(&mut r, |r| {
            matches!(r.state().waiting_for, WaitingFor::DeclareAttackers { .. })
        });
        assert!(!r.state().objects[&attacker].tapped, "combat {combat}");
        assert!(r.state().objects[&idle].tapped, "it did not attack");
        connect(&mut r, &[attacker], P1);
        pass_until(&mut r, |r| r.state().phase == Phase::EndCombat);
        assert_eq!(r.life(P1), life - 2 * combat);
    }
    pass_until(&mut r, |r| r.state().phase == Phase::PostCombatMain);
}

// ---- Smuggler's Surprise ----

fn smuggler(s: &mut GameScenario) -> ObjectId {
    s.add_spell_to_hand_from_oracle(P0, "Smuggler's Surprise", true, oracle::SMUGGLERS_SURPRISE)
        .with_mana_cost(ManaCost::zero())
        .id()
}

/// Mode one: at most two of the milled creature and land cards go to hand.
#[test]
fn smugglers_surprise_takes_up_to_two_of_the_milled_cards() {
    let mut s = table(2, Phase::PreCombatMain);
    fund(&mut s, P0);
    let sorcery = s.add_spell_to_library_top(P0, "Milled Sorcery", false).id();
    let land = s.add_land_to_library_top(P0, "Milled Land").id();
    let one = s.add_creature_to_library_top(P0, "Milled One", 1, 1).id();
    let two = s.add_creature_to_library_top(P0, "Milled Two", 2, 2).id();
    let spell = smuggler(&mut s);
    let mut r = s.build();
    r.cast(spell).modes(&[0]).accept_optional().resolve();
    let WaitingFor::EffectZoneChoice {
        cards,
        count,
        min_count,
        ..
    } = &r.state().waiting_for
    else {
        panic!("expected a card choice, got {:?}", r.state().waiting_for);
    };
    assert_eq!((*min_count, *count), (0, 2));
    assert_eq!(cards.len(), 3);
    assert!(!cards.contains(&sorcery));
    r.act(GameAction::SelectCards {
        cards: vec![land, two],
    })
    .expect("take two");
    r.advance_until_stack_empty();
    assert_eq!(
        [land, two, one, sorcery].map(|id| zone(&r, id)),
        [Zone::Hand, Zone::Hand, Zone::Graveyard, Zone::Graveyard]
    );
}

/// Mode two: up to two creature cards from hand enter. Mode three: only the
/// creature with power 4 or greater gains the keywords.
#[test]
fn smugglers_surprise_puts_creatures_in_and_protects_the_big_ones() {
    let mut s = table(2, Phase::PreCombatMain);
    fund(&mut s, P0);
    let small = s.add_creature_to_hand(P0, "Small", 3, 3).id();
    let big = s.add_creature_to_hand(P0, "Big", 4, 4).id();
    let third = s.add_creature_to_hand(P0, "Third", 5, 5).id();
    let spell = smuggler(&mut s);
    let mut r = s.build();
    r.cast(spell)
        .modes(&[1, 2])
        .accept_optional()
        .effect_zone(&[small, big])
        .resolve();
    r.advance_until_stack_empty();
    assert_eq!(
        [small, big, third].map(|id| zone(&r, id)),
        [Zone::Battlefield, Zone::Battlefield, Zone::Hand]
    );
    for (id, protected) in [(small, false), (big, true)] {
        let object = &r.state().objects[&id];
        assert_eq!(object.has_keyword(&Keyword::Hexproof), protected);
        assert_eq!(object.has_keyword(&Keyword::Indestructible), protected);
    }
}

// ---- Twinflame ----

/// CR 707.2 + CR 702.10: one hasty copy of each target, and every copy is exiled
/// at the beginning of the next end step while the originals stay.
#[test]
fn twinflame_copies_each_target_and_exiles_the_copies() {
    let mut s = table(2, Phase::PreCombatMain);
    fund(&mut s, P0);
    let bears = [1, 2, 3].map(|i| s.add_creature(P0, &format!("Bear {i}"), i, i).id());
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Twinflame", false, oracle::TWINFLAME)
        .with_mana_cost(ManaCost::generic(2))
        .id();
    let mut r = s.build();
    r.cast(spell).target_objects(&bears[..2]).resolve();
    let tokens: Vec<_> = tokens_named(&r, "Bear");
    let mut powers: Vec<_> = tokens
        .iter()
        .map(|id| r.state().objects[id].power(Reader::Outside))
        .collect();
    powers.sort();
    assert_eq!(powers, [Some(1), Some(2)], "one copy of each target");
    for id in &tokens {
        assert!(r.state().objects[id].has_keyword(&Keyword::Haste));
    }
    pass_until(&mut r, |r| r.state().active_player == P1);
    assert!(tokens_named(&r, "Bear").is_empty(), "the copies are exiled");
    for bear in bears {
        assert_eq!(zone(&r, bear), Zone::Battlefield);
    }
}

// ---- Ghouls' Night Out ----

/// One creature card from each player's graveyard returns under your control, and
/// every one of them is a black Zombie with decayed.
#[test]
fn ghouls_night_out_returns_one_zombie_from_each_graveyard() {
    let mut s = table(3, Phase::PreCombatMain);
    fund(&mut s, P0);
    let dead = [P0, P1, P2].map(|seat| {
        s.add_creature_to_graveyard(seat, &format!("Dead {}", seat.0), 2, 2)
            .id()
    });
    let left = s.add_creature_to_graveyard(P1, "Left Behind", 5, 5).id();
    let spell = s
        .add_spell_to_hand_from_oracle(P0, "Ghouls' Night Out", false, oracle::GHOULS_NIGHT_OUT)
        .with_mana_cost(ManaCost::generic(3))
        .id();
    let mut r = s.build();
    announce(&mut r, spell);
    // CR 608.2c: you choose the order of the players; each then offers one card.
    for (seat, card) in [P0, P1, P2].into_iter().zip(dead) {
        pass_until(&mut r, |r| {
            !matches!(r.state().waiting_for, WaitingFor::Priority { .. })
        });
        if matches!(
            r.state().waiting_for,
            WaitingFor::ChooseFromZoneOpponentChooser { .. }
        ) {
            r.act(GameAction::ChooseZoneOpponentChooser { opponent: seat })
                .expect("next player");
        }
        assert!(matches!(
            r.state().waiting_for,
            WaitingFor::ChooseFromZoneChoice { .. }
        ));
        r.act(GameAction::SelectCards { cards: vec![card] })
            .expect("choose the card");
    }
    r.advance_until_stack_empty();
    for card in dead {
        let object = &r.state().objects[&card];
        assert_eq!(object.zone, Zone::Battlefield);
        assert_eq!(object.controller, P0);
        assert!(object.color.contains(&ManaColor::Black), "black");
        assert!(object
            .card_types
            .subtypes
            .iter()
            .any(|subtype| subtype == "Zombie"));
        assert!(object.has_keyword(&Keyword::Decayed));
    }
    assert_eq!(zone(&r, left), Zone::Graveyard);
}
