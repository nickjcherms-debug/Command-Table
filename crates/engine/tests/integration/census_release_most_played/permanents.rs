//! Artifacts, creatures, enchantments and lands.

use engine::game::casting::can_cast_object_now;
use engine::game::combat::AttackTarget;
use engine::game::object_reads::Reader;
use engine::game::scenario::{GameRunner, P0, P1};
use engine::game::scenario_db::GameScenarioDbExt;
use engine::types::ability::TargetRef;
use engine::types::actions::GameAction;
use engine::types::card_type::CoreType;
use engine::types::counter::CounterType;
use engine::types::game_state::{CastPaymentMode, WaitingFor};
use engine::types::identifiers::ObjectId;
use engine::types::keywords::Keyword;
use engine::types::mana::{ManaCost, ManaType};
use engine::types::phase::Phase;
use engine::types::zones::Zone;

use super::*;

const MURDER: &str = "Destroy target creature.";
const UNSUMMON: &str = "Return target creature to its owner's hand.";
const TIME_WALK: &str = "Take an extra turn after this one.";
const ACT_OF_TREASON: &str = "Gain control of target creature until end of turn. Untap that creature. It gains haste until end of turn. (It can attack and {T} this turn.)";

fn free(s: &mut GameScenario, player: PlayerId, name: &str, instant: bool, text: &str) -> ObjectId {
    s.add_spell_to_hand_from_oracle(player, name, instant, text)
        .with_mana_cost(ManaCost::zero())
        .id()
}

// ---- Trouble in Pairs ----

/// P1 takes no extra turn; P0, its controller, does.
#[test]
fn trouble_in_pairs_skips_only_an_opponents_extra_turn() {
    for (caster, next) in [(P1, P0), (P0, P0)] {
        let mut s = table(2, Phase::PreCombatMain);
        s.add_enchantment_from_oracle(P0, "Trouble in Pairs", oracle::TROUBLE_IN_PAIRS);
        let walk = free(&mut s, caster, "Time Walk", true, TIME_WALK);
        let mut r = s.build();
        if caster == P1 {
            pass_until(&mut r, |r| {
                r.state().active_player == P1 && r.state().phase == Phase::PreCombatMain
            });
        }
        let turn = r.state().turn_number;
        r.cast(walk).resolve();
        pass_until(&mut r, |r| {
            r.state().turn_number > turn && r.state().phase == Phase::PreCombatMain
        });
        assert_eq!(
            r.state().active_player,
            next,
            "after {caster:?}'s extra turn"
        );
    }
}

/// Two attackers at you, the second draw and the second spell each draw once.
#[test]
fn trouble_in_pairs_draws_for_attacks_draws_and_spells() {
    let mut s = table(2, Phase::PreCombatMain);
    s.add_enchantment_from_oracle(P0, "Trouble in Pairs", oracle::TROUBLE_IN_PAIRS);
    let attackers = [1, 2].map(|i| s.add_creature(P1, &format!("Raider {i}"), 1, 1).id());
    let spells = [0, 1, 2].map(|i| zero(&mut s, P1, &format!("Spell {i}")));
    let extra_draw = free(&mut s, P1, "Reach", true, "Draw a card.");
    let mut r = s.build();
    pass_until(&mut r, |r| {
        r.state().active_player == P1
            && r.state().phase == Phase::PreCombatMain
            && r.state().stack.is_empty()
    });
    let hand = |r: &GameRunner| r.state().players[0].hand.len();
    let mut held = hand(&r);
    for (spell, drawn) in [
        (spells[0], 0),
        (spells[1], 1),
        (spells[2], 0),
        (extra_draw, 1),
    ] {
        r.cast(spell).resolve();
        r.advance_until_stack_empty();
        assert_eq!(hand(&r), held + drawn);
        held += drawn;
    }
    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareAttackers { .. })
    });
    r.declare_attackers(&attackers.map(|id| (id, AttackTarget::Player(P0))))
        .expect("attack with two");
    r.advance_until_stack_empty();
    assert_eq!(hand(&r), held + 1);
}

// ---- Whip of Erebos ----

/// The returned creature has haste, is exiled at the next end step, and is exiled
/// instead of going anywhere else before that.
#[test]
fn whip_of_erebos_exiles_the_creature_whenever_it_would_leave() {
    for early in [Some((MURDER, "Murder")), Some((UNSUMMON, "Unsummon")), None] {
        let mut s = table(2, Phase::PreCombatMain);
        fund(&mut s, P0);
        let whip = s
            .add_artifact_from_oracle(P0, "Whip of Erebos", oracle::WHIP_OF_EREBOS)
            .id();
        let dead = s.add_creature_to_graveyard(P0, "Dead Bear", 2, 2).id();
        let bystander = s.add_creature(P0, "Bystander", 2, 2).id();
        let removal = early.map(|(text, name)| free(&mut s, P0, name, true, text));
        let second = free(&mut s, P0, "Murder", true, MURDER);
        let mut r = s.build();
        r.activate(whip, 0).target_object(dead).resolve();
        let returned = &r.state().objects[&dead];
        assert_eq!(returned.zone, Zone::Battlefield);
        assert!(returned.has_keyword(&Keyword::Haste));
        assert!(returned.has_keyword(&Keyword::Lifelink));
        match removal {
            Some(removal) => {
                r.cast(removal).target_object(dead).resolve();
            }
            None => pass_until(&mut r, |r| {
                r.state().phase == Phase::End && r.state().stack.is_empty()
            }),
        }
        r.advance_until_stack_empty();
        assert_eq!(zone(&r, dead), Zone::Exile, "{early:?}");
        r.cast(second).target_object(bystander).resolve();
        assert_eq!(zone(&r, bystander), Zone::Graveyard, "only that creature");
    }
}

// ---- Enduring Innocence, Enduring Courage ----

/// CR 400.7 + CR 205.1b: it dies as a creature and returns as an enchantment
/// that is not a creature, under its OWNER's control even when it was stolen.
/// When the noncreature enchantment dies, it stays in the graveyard.
#[test]
fn enduring_glimmers_return_as_noncreature_enchantments_to_their_owner() {
    for (name, text) in [
        ("Enduring Innocence", oracle::ENDURING_INNOCENCE),
        ("Enduring Courage", oracle::ENDURING_COURAGE),
    ] {
        let mut s = table(2, Phase::PreCombatMain);
        let glimmer = s
            .add_creature_from_oracle(P1, name, 2, 1, text)
            .as_enchantment()
            .as_creature()
            .id();
        let steal = free(&mut s, P0, "Act of Treason", false, ACT_OF_TREASON);
        let murder = free(&mut s, P0, "Murder", true, MURDER);
        let wreck = free(&mut s, P0, "Demystify", true, "Destroy target enchantment.");
        let mut r = s.build();
        r.cast(steal).target_object(glimmer).resolve();
        assert_eq!(r.state().objects[&glimmer].controller, P0, "reach: stolen");
        r.cast(murder).target_object(glimmer).resolve();
        r.advance_until_stack_empty();
        let back = &r.state().objects[&glimmer];
        assert_eq!(back.zone, Zone::Battlefield, "{name}");
        assert_eq!(back.controller, P1, "{name}: under its owner's control");
        assert_eq!(back.card_types.core_types, vec![CoreType::Enchantment]);
        r.cast(wreck).target_object(glimmer).resolve();
        r.advance_until_stack_empty();
        assert_eq!(zone(&r, glimmer), Zone::Graveyard, "{name}: not a creature");
    }
}

// ---- Valgavoth, Terror Eater ----

/// "A card you didn't control": an opponent's card is exiled from any zone, but
/// one you controlled when it left the battlefield goes to the graveyard.
#[test]
fn valgavoth_exiles_only_cards_you_did_not_control() {
    let mut s = table(2, Phase::PreCombatMain);
    s.add_creature_from_oracle(
        P0,
        "Valgavoth, Terror Eater",
        9,
        9,
        oracle::VALGAVOTH_TERROR_EATER,
    );
    let theirs = s.add_creature(P1, "Their Bear", 2, 2).id();
    let stolen = s.add_creature(P1, "Stolen Bear", 2, 2).id();
    let mine = s.add_creature(P0, "My Bear", 2, 2).id();
    let top = s.add_spell_to_library_top(P1, "Milled Card", false).id();
    let steal = free(&mut s, P0, "Act of Treason", false, ACT_OF_TREASON);
    let kill = [0, 1, 2].map(|_| free(&mut s, P0, "Murder", true, MURDER));
    let mill = free(&mut s, P0, "Glimpse", false, "Target player mills a card.");
    let mut r = s.build();
    r.cast(steal).target_object(stolen).resolve();
    for (spell, victim) in kill.into_iter().zip([theirs, stolen, mine]) {
        r.cast(spell).target_object(victim).resolve();
    }
    r.cast(mill).target_player(P1).resolve();
    assert_eq!(
        [theirs, stolen, mine, top].map(|id| zone(&r, id)),
        [Zone::Exile, Zone::Graveyard, Zone::Graveyard, Zone::Exile]
    );
}

// ---- Palantír of Orthanc ----

/// The opponent declines: you mill X and that player loses life equal to the
/// milled cards' total mana value, without Palantír's own {3}. The opponent accepts: you draw, nothing else.
#[test]
fn palantir_of_orthanc_lets_the_opponent_choose() {
    for accept in [false, true] {
        let mut s = table(2, Phase::PreCombatMain);
        let palantir = s
            .add_artifact_from_oracle(P0, "Palantír of Orthanc", oracle::PALANTIR_OF_ORTHANC)
            .with_mana_cost(ManaCost::generic(3))
            .id();
        s.with_counter(palantir, CounterType::Generic("influence".into()), 2);
        for (i, cost) in [9, 4, 3, 2].into_iter().enumerate() {
            s.add_spell_to_library_top(P0, &format!("Costly {i}"), false)
                .with_mana_cost(ManaCost::generic(cost));
        }
        let mut r = s.build();
        let hand = r.state().players[0].hand.len();
        pass_until(&mut r, |r| !r.state().stack.is_empty());
        for _ in 0..12 {
            match r.state().waiting_for.clone() {
                WaitingFor::Priority { .. } if r.state().stack.is_empty() => break,
                WaitingFor::Priority { .. } => pass(&mut r),
                WaitingFor::ScryChoice { cards, .. } => {
                    r.act(GameAction::SelectCards { cards }).expect("keep both");
                }
                WaitingFor::TriggerTargetSelection { .. } => {
                    r.act(GameAction::ChooseTarget {
                        target: Some(TargetRef::Player(P1)),
                    })
                    .expect("target P1");
                }
                WaitingFor::OptionalEffectChoice { player, .. } => {
                    assert_eq!(player, P1, "the opponent decides");
                    r.act(GameAction::DecideOptionalEffect { accept })
                        .expect("decide");
                }
                other => panic!("unexpected {other:?}"),
            }
        }
        let drawn = r.state().players[0].hand.len() - hand;
        let milled = r.state().players[0].graveyard.len();
        // Three influence counters mill mana values 2 + 3 + 4.
        let expected = if accept { (1, 0, 20) } else { (0, 3, 11) };
        assert_eq!((drawn, milled, r.life(P1)), expected);
    }
}

// ---- Rankle, Master of Pranks ----

/// CR 700.2d: "choose any number" allows every mode and allows none.
#[test]
fn rankle_allows_any_number_of_modes() {
    for modes in [vec![], vec![0, 1, 2]] {
        let mut s = table(2, Phase::PreCombatMain);
        let rankle = s
            .add_creature_from_oracle(
                P0,
                "Rankle, Master of Pranks",
                3,
                3,
                oracle::RANKLE_MASTER_OF_PRANKS,
            )
            .id();
        s.add_creature(P1, "Victim", 1, 1);
        s.add_card_to_hand(P0, "Held");
        s.add_card_to_hand(P1, "Held");
        let mut r = s.build();
        connect(&mut r, &[rankle], P1);
        pass_until(&mut r, |r| {
            matches!(r.state().waiting_for, WaitingFor::DeclareBlockers { .. })
                || !r.state().stack.is_empty()
                || !matches!(
                    r.state().waiting_for,
                    WaitingFor::Priority { .. } | WaitingFor::DeclareBlockers { .. }
                )
        });
        if matches!(r.state().waiting_for, WaitingFor::DeclareBlockers { .. }) {
            r.declare_blockers(&[]).expect("no block");
        }
        for _ in 0..30 {
            if !matches!(r.state().waiting_for, WaitingFor::Priority { .. }) {
                break;
            }
            pass(&mut r);
        }
        assert!(
            matches!(r.state().waiting_for, WaitingFor::AbilityModeChoice { .. }),
            "{:?}",
            r.state().waiting_for
        );
        let life = [r.life(P0), r.life(P1)];
        let none = modes.is_empty();
        r.act(GameAction::SelectModes { indices: modes })
            .expect("any number of modes is legal");
        for _ in 0..30 {
            match r.state().waiting_for.clone() {
                WaitingFor::Priority { .. } if r.state().stack.is_empty() => break,
                WaitingFor::Priority { .. } => pass(&mut r),
                WaitingFor::DiscardChoice { cards, count, .. }
                | WaitingFor::EffectZoneChoice { cards, count, .. } => {
                    let cards = cards.into_iter().take(count).collect();
                    r.act(GameAction::SelectCards { cards }).expect("choose");
                }
                other => panic!("unexpected {other:?}"),
            }
        }
        let lost = i32::from(!none);
        assert_eq!([r.life(P0), r.life(P1)], [life[0] - lost, life[1] - lost]);
        assert_eq!(
            zone(&r, rankle),
            if none {
                Zone::Battlefield
            } else {
                Zone::Graveyard
            }
        );
    }
}

// ---- Case of the Locked Hothouse ----

/// CR 720.3a: six lands leave it unsolved, seven solve it at your end step; solved,
/// it lets you cast a creature spell from the top of your library.
#[test]
fn case_of_the_locked_hothouse_solves_at_seven_lands() {
    for (lands, solved) in [(6, false), (7, true)] {
        let mut s = table(2, Phase::PreCombatMain);
        let case = {
            let mut case = s.add_enchantment_from_oracle(P0, "Case of the Locked Hothouse", "");
            case.with_subtypes(vec!["Case"])
                .from_oracle_text_with_keywords(&["solved"], oracle::CASE_OF_THE_LOCKED_HOTHOUSE);
            case.id()
        };
        for i in 0..lands {
            s.add_land(P0, &format!("Land {i}"));
        }
        let mut r = s.build();
        pass_until(&mut r, |r| {
            r.state().active_player == P1 && r.state().phase == Phase::Upkeep
        });
        let is_solved = r.state().objects[&case]
            .case_state
            .as_ref()
            .is_some_and(|case| case.is_solved);
        assert_eq!(is_solved, solved, "{lands} lands");
    }
}

/// CR 720.3a: both Cases solve at their controller's end step and at no other. The
/// requirement is met during the opponent's turn, so that end step passes by.
#[test]
fn cases_do_not_solve_at_an_opponents_end_step() {
    for (name, text) in [
        (
            "Case of the Locked Hothouse",
            oracle::CASE_OF_THE_LOCKED_HOTHOUSE,
        ),
        ("Case of the Lost Witness", oracle::CASE_OF_THE_LOST_WITNESS),
    ] {
        let mut s = table(2, Phase::PreCombatMain);
        let case = {
            let mut case = s.add_enchantment_from_oracle(P0, name, "");
            case.with_subtypes(vec!["Case"])
                .from_oracle_text_with_keywords(&["solved"], text);
            case.id()
        };
        for i in 0..7 {
            s.add_land(P0, &format!("Land {i}"));
        }
        s.add_creature(P0, "Fblthp", 1, 1)
            .as_legendary()
            .with_subtypes(vec!["Homunculus"]);
        let mut r = s.build();
        r.state_mut().active_player = P1;
        r.state_mut().priority_player = P1;
        r.state_mut().waiting_for = WaitingFor::Priority { player: P1 };
        let solved = |r: &GameRunner| {
            r.state().objects[&case]
                .case_state
                .as_ref()
                .is_some_and(|case| case.is_solved)
        };
        pass_until(&mut r, |r| {
            r.state().active_player == P0 && r.state().phase == Phase::Upkeep
        });
        assert!(!solved(&r), "{name}: an opponent's end step");
        pass_until(&mut r, |r| {
            r.state().active_player == P1 && r.state().phase == Phase::Upkeep
        });
        assert!(solved(&r), "{name}: your end step");
    }
}

// ---- Arwen, Weaver of Hope ----

/// Another creature you control enters with counters equal to Arwen's toughness;
/// an opponent's does not.
#[test]
fn arwen_gives_entering_creatures_counters_equal_to_her_toughness() {
    let mut s = table(2, Phase::PreCombatMain);
    s.add_creature_from_oracle(
        P0,
        "Arwen, Weaver of Hope",
        2,
        1,
        oracle::ARWEN_WEAVER_OF_HOPE,
    )
    .with_plus_counters(2);
    let bear = s
        .add_creature_to_hand(P0, "Bear", 2, 2)
        .with_mana_cost(ManaCost::zero())
        .id();
    let mut r = s.build();
    r.cast(bear).resolve();
    let counters = r.state().objects[&bear]
        .counters(Reader::Outside)
        .get(&CounterType::Plus1Plus1)
        .copied()
        .unwrap_or(0);
    assert_eq!(counters, 3, "toughness 1 + two counters");
}

// ---- Hostage Taker ----

/// You may cast the exiled card with mana of any type, and it returns when
/// Hostage Taker leaves. Once it does, the permission is gone.
#[test]
fn hostage_taker_casts_the_hostage_with_any_mana_while_it_stays_exiled() {
    for cast_it in [true, false] {
        let mut s = table(2, Phase::PreCombatMain);
        s.with_mana_pool(P0, mana(ManaType::Blue, 2));
        let taker = s
            .add_creature_to_hand_from_oracle(P0, "Hostage Taker", 2, 3, oracle::HOSTAGE_TAKER)
            .with_mana_cost(ManaCost::zero())
            .id();
        let hostage = s
            .add_creature(P1, "Green Hostage", 3, 3)
            .with_mana_cost(ManaCost::Cost {
                shards: vec![
                    engine::types::mana::ManaCostShard::Green,
                    engine::types::mana::ManaCostShard::Green,
                ],
                generic: 0,
            })
            .id();
        let murder = free(&mut s, P0, "Murder", true, MURDER);
        let mut r = s.build();
        r.cast(taker).target_object(hostage).resolve();
        r.advance_until_stack_empty();
        assert_eq!(zone(&r, hostage), Zone::Exile);
        assert!(
            can_cast_object_now(r.state(), P0, hostage),
            "blue pays green"
        );
        assert!(!can_cast_object_now(r.state(), P1, hostage));
        if cast_it {
            r.cast(hostage).resolve();
            assert_eq!(r.state().objects[&hostage].controller, P0);
        }
        r.cast(murder).target_object(taker).resolve();
        r.advance_until_stack_empty();
        let object = &r.state().objects[&hostage];
        assert_eq!(object.zone, Zone::Battlefield);
        assert_eq!(object.controller, if cast_it { P0 } else { P1 });
        assert!(!can_cast_object_now(r.state(), P0, hostage));
    }
}

// ---- Port Razer ----

/// After it hits P1 there is another combat, in which it may attack P2 but not
/// P1 again.
#[test]
fn port_razer_cannot_attack_the_same_player_twice_in_a_turn() {
    let mut s = table(3, Phase::PreCombatMain);
    let razer = s
        .add_creature_from_oracle(P0, "Port Razer", 4, 4, oracle::PORT_RAZER)
        .id();
    let other = s.add_creature(P0, "Other", 1, 1).id();
    let mut r = s.build();
    connect(&mut r, &[razer, other], P1);
    pass_until(&mut r, |r| r.state().phase == Phase::EndCombat);
    pass_until(&mut r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareAttackers { .. })
    });
    assert!(!r.state().objects[&razer].tapped && !r.state().objects[&other].tapped);
    assert!(r
        .declare_attackers(&[(razer, AttackTarget::Player(P1))])
        .is_err());
    r.declare_attackers(&[
        (razer, AttackTarget::Player(P2)),
        (other, AttackTarget::Player(P1)),
    ])
    .expect("another player, or another creature, is fine");
}

// ---- Silver Shroud Costume ----

/// The entering Equipment attaches itself to the target, which gains shroud
/// until end of turn and can't be blocked while equipped.
#[test]
fn silver_shroud_costume_attaches_itself_and_grants_shroud() {
    let mut s = table(2, Phase::PreCombatMain);
    let bear = s.add_creature(P0, "Bear", 2, 2).id();
    s.add_creature(P0, "Other Bear", 2, 2);
    let costume = s
        .add_artifact_to_hand_from_oracle(
            P0,
            "Silver Shroud Costume",
            oracle::SILVER_SHROUD_COSTUME,
        )
        .with_subtypes(vec!["Equipment"])
        .with_mana_cost(ManaCost::zero())
        .id();
    let mut r = s.build();
    r.cast(costume).target_object(bear).resolve();
    r.advance_until_stack_empty();
    let object = &r.state().objects[&bear];
    assert_eq!(object.attachments, vec![costume]);
    assert!(object.has_keyword(&Keyword::Shroud));
    pass_until(&mut r, |r| r.state().active_player == P1);
    let object = &r.state().objects[&bear];
    assert!(!object.has_keyword(&Keyword::Shroud));
    assert_eq!(object.attachments, vec![costume]);
}

// ---- The Black Gate ----

/// Only a player with the most life can be chosen, and only that player's
/// creatures can't block the target.
#[test]
fn the_black_gate_stops_blocks_by_the_player_with_the_most_life() {
    let mut s = table(3, Phase::PreCombatMain);
    fund(&mut s, P0);
    s.with_life(P0, 30).with_life(P1, 40).with_life(P2, 40);
    let gate = s
        .add_land_from_oracle(P0, "The Black Gate", oracle::THE_BLACK_GATE)
        .id();
    let attacker = s.add_creature(P0, "Attacker", 2, 2).id();
    let blockers = [P1, P2].map(|p| s.add_creature(p, "Blocker", 1, 1).id());
    let mut r = s.build();
    r.act(GameAction::ActivateAbility {
        source_id: gate,
        ability_index: 1,
        payment_mode: CastPaymentMode::Auto,
    })
    .expect("activate");
    for _ in 0..10 {
        match r.state().waiting_for.clone() {
            WaitingFor::Priority { .. } if r.state().stack.is_empty() => break,
            WaitingFor::Priority { .. } => pass(&mut r),
            WaitingFor::TargetSelection { .. } => {
                r.act(GameAction::ChooseTarget {
                    target: Some(TargetRef::Object(attacker)),
                })
                .expect("target");
            }
            WaitingFor::NamedChoice { options, .. } => {
                assert_eq!(options, ["1", "2"], "only the tied leaders");
                r.act(GameAction::ChooseOption { choice: "1".into() })
                    .expect("choose P1");
            }
            other => panic!("unexpected {other:?}"),
        }
    }
    for (defender, blocker, blockable) in [(P1, blockers[0], false), (P2, blockers[1], true)] {
        let mut r = GameRunner::from_state(r.state().clone());
        pass_until(&mut r, |r| {
            matches!(r.state().waiting_for, WaitingFor::DeclareAttackers { .. })
        });
        r.declare_attackers(&[(attacker, AttackTarget::Player(defender))])
            .expect("attack");
        for _ in 0..10 {
            if !matches!(r.state().waiting_for, WaitingFor::Priority { .. }) {
                break;
            }
            pass(&mut r);
            if r.state().phase > Phase::DeclareBlockers {
                break;
            }
        }
        let blocked = matches!(r.state().waiting_for, WaitingFor::DeclareBlockers { .. })
            && r.declare_blockers(&[(blocker, attacker)]).is_ok();
        assert_eq!(blocked, blockable, "{defender:?}");
    }
}

// ---- Druid Class ----

/// At level 3 the land is a creature with haste whose power and toughness are
/// the number of lands you control, and it is still a land.
#[test]
fn druid_class_level_three_animates_a_hasty_land() {
    let mut s = table(2, Phase::PreCombatMain);
    fund(&mut s, P0);
    let class = s
        .add_enchantment_from_oracle(P0, "Druid Class", "")
        .with_subtypes(vec!["Class"])
        .from_oracle_text(oracle::DRUID_CLASS)
        .id();
    let lands = [0, 1, 2].map(|i| s.add_land(P0, &format!("Land {i}")).id());
    let mut r = s.build();
    r.activate(class, 0).resolve();
    r.activate(class, 1).target_object(lands[1]).resolve();
    r.advance_until_stack_empty();
    if matches!(
        r.state().waiting_for,
        WaitingFor::TriggerTargetSelection { .. }
    ) {
        r.act(GameAction::ChooseTarget {
            target: Some(TargetRef::Object(lands[1])),
        })
        .expect("target");
        r.advance_until_stack_empty();
    }
    let land = &r.state().objects[&lands[1]];
    assert!(land.card_types.core_types.contains(&CoreType::Creature));
    assert!(land.card_types.core_types.contains(&CoreType::Land));
    assert_eq!(
        (land.power(Reader::Outside), land.toughness(Reader::Outside)),
        (Some(3), Some(3))
    );
    assert!(land.has_keyword(&Keyword::Haste));
    pass_until(&mut r, |r| r.state().active_player == P1);
    assert!(
        r.state().objects[&lands[1]].has_keyword(&Keyword::Haste),
        "no duration"
    );
}

// ---- Overlord of the Hauntwoods ----

/// The token is a tapped colorless land named Everywhere with every basic land
/// type, so it taps for any colour.
#[test]
fn overlord_of_the_hauntwoods_makes_everywhere() {
    let mut s = table(2, Phase::PreCombatMain);
    let overlord = s
        .add_creature_to_hand_from_oracle(
            P0,
            "Overlord of the Hauntwoods",
            6,
            5,
            oracle::OVERLORD_OF_THE_HAUNTWOODS,
        )
        .with_mana_cost(ManaCost::zero())
        .id();
    let mut r = s.build();
    r.cast(overlord).resolve();
    r.advance_until_stack_empty();
    let token = r
        .state()
        .objects
        .values()
        .find(|object| object.is_token)
        .expect("a token");
    assert_eq!(token.name, "Everywhere");
    assert!(token.tapped && token.color.is_empty());
    assert_eq!(token.card_types.core_types, vec![CoreType::Land]);
    let mut subtypes = token.card_types.subtypes.clone();
    subtypes.sort();
    assert_eq!(
        subtypes,
        ["Forest", "Island", "Mountain", "Plains", "Swamp"]
    );
}

// ---- Arcane Lighthouse ----

/// CR 113.11: after the ability resolves, an opponent's creature loses hexproof
/// and shroud, and a later effect this turn can't give them back. Your own
/// creatures keep theirs, and everything returns next turn.
#[test]
fn arcane_lighthouse_strips_and_denies_hexproof_and_shroud() {
    let mut s = table(2, Phase::PreCombatMain);
    fund(&mut s, P0);
    let lighthouse = s
        .add_land_from_oracle(P0, "Arcane Lighthouse", oracle::ARCANE_LIGHTHOUSE)
        .id();
    let theirs = s
        .add_creature_from_oracle(P1, "Troll", 2, 2, "Hexproof")
        .id();
    let plain = s.add_creature(P1, "Ogre", 3, 3).id();
    let mine = s
        .add_creature_from_oracle(P0, "Seraph", 2, 2, "Shroud")
        .id();
    let ranger = free(
        &mut s,
        P1,
        "Ranger's Guile",
        true,
        "Target creature you control gets +1/+1 and gains hexproof until end of turn.",
    );
    let mut r = s.build();
    r.activate(lighthouse, 1).resolve();
    let has = |r: &GameRunner, id: ObjectId, keyword: Keyword| {
        r.state().objects[&id].has_keyword(&keyword)
    };
    assert!(!has(&r, theirs, Keyword::Hexproof));
    assert!(has(&r, mine, Keyword::Shroud), "only opponents' creatures");
    pass(&mut r);
    r.cast(ranger).target_object(plain).resolve();
    assert_eq!(
        r.state().objects[&plain].power(Reader::Outside),
        Some(4),
        "reach: the pump resolved"
    );
    assert!(!has(&r, plain, Keyword::Hexproof), "can't have hexproof");
    pass_until(&mut r, |r| r.state().active_player == P1);
    assert!(has(&r, theirs, Keyword::Hexproof), "until end of turn");
}

// ---- Battle Angels of Tyr ----

/// Each rider checks the damaged player against every other player, strictly: a
/// tie for the most gives nothing.
#[test]
fn battle_angels_reward_each_lead_the_damaged_player_has() {
    // (P1 lands, P1 extra cards, P1 life) against P2's two lands, one card, 30 life.
    for (lands, cards, life, leads) in [
        (3, 2, 40, [true, true, true]),
        (2, 1, 34, [false, false, false]),
        (3, 0, 20, [false, true, false]),
    ] {
        let mut s = table(3, Phase::PreCombatMain);
        s.with_life(P0, 10).with_life(P1, life).with_life(P2, 30);
        let angels = s
            .add_creature(P0, "Battle Angels of Tyr", 4, 4)
            .from_oracle_text_with_keywords(&["Flying"], oracle::BATTLE_ANGELS_OF_TYR)
            .id();
        for i in 0..lands {
            s.add_land(P1, &format!("P1 Land {i}"));
        }
        for i in 0..2 {
            s.add_land(P2, &format!("P2 Land {i}"));
        }
        for i in 0..cards {
            zero(&mut s, P1, &format!("P1 Card {i}"));
        }
        zero(&mut s, P2, "P2 Card");
        let mut r = s.build();
        let hand = r.state().players[0].hand.len();
        connect(&mut r, &[angels], P1);
        for _ in 0..40 {
            match r.state().waiting_for.clone() {
                WaitingFor::Priority { .. } if r.state().phase <= Phase::CombatDamage => {
                    pass(&mut r)
                }
                WaitingFor::DeclareBlockers { .. } => {
                    r.declare_blockers(&[]).expect("no block");
                }
                WaitingFor::OptionalEffectChoice { .. } => {
                    r.act(GameAction::DecideOptionalEffect { accept: false })
                        .expect("no myriad");
                }
                _ => break,
            }
        }
        assert_eq!(r.life(P1), life - 4, "reach: the damage was dealt");
        assert_eq!(
            [
                r.state().players[0].hand.len() == hand + 1,
                tokens_named(&r, "Treasure").len() == 1,
                r.life(P0) == 13,
            ],
            leads,
            "{lands} lands, {cards} cards, {life} life"
        );
    }
}

// ---- Golden Guardian ----

/// Player report: the Guardian died to its own fight and never came back. With
/// the printed two-faced card it returns as Gold-Forge Garrison, a land that taps
/// for two mana.
#[test]
fn card_report_214_regression() {
    let Some(db) = crate::support::shared_card_db() else {
        panic!("the integration card fixture is committed");
    };
    let mut s = table(2, Phase::PreCombatMain);
    fund(&mut s, P0);
    let guardian = s.add_real_card(P0, "Golden Guardian", Zone::Battlefield, db);
    let partner = s.add_creature(P0, "Partner", 6, 6).id();
    let mut r = s.build();
    r.activate(guardian, 0).target_object(partner).resolve();
    r.advance_until_stack_empty();
    let object = &r.state().objects[&guardian];
    assert_eq!(object.zone, Zone::Battlefield);
    assert_eq!(object.controller, P0);
    assert_eq!(object.name, "Gold-Forge Garrison");
    assert!(object.card_types.core_types.contains(&CoreType::Land));
    assert_eq!(
        zone(&r, partner),
        Zone::Battlefield,
        "4 damage on 6 toughness"
    );
}
