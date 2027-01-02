//! Runtime witnesses for the most-played Commander cards whose
//! `confirmed-misparses.toml` rows or unsupported clauses this batch resolves.
//! Every card is built from its verbatim Oracle text ([`oracle`]) and played
//! through the public cast, activate and combat pipeline.

use engine::game::combat::AttackTarget;
use engine::game::scenario::{GameRunner, GameScenario};
use engine::types::actions::GameAction;
use engine::types::confirmed_misparse::ConfirmedMisparses;
use engine::types::game_state::{CastPaymentMode, WaitingFor};
use engine::types::identifiers::ObjectId;
use engine::types::mana::{ManaCost, ManaType, ManaUnit};
use engine::types::phase::Phase;
use engine::types::player::PlayerId;
use engine::types::zones::Zone;

mod oracle;
mod permanents;
mod spells;

const P2: PlayerId = PlayerId(2);

/// `players` seats, `phase` of P0's turn, and a library for everyone.
fn table(players: u8, phase: Phase) -> GameScenario {
    let mut s = GameScenario::new_n_player(players, 42);
    s.at_phase(phase);
    for seat in 0..players {
        for i in 0..12 {
            s.add_card_to_library_top(PlayerId(seat), &format!("Filler {i}"));
        }
    }
    s
}

fn mana(kind: ManaType, amount: usize) -> Vec<ManaUnit> {
    vec![ManaUnit::new(kind, ObjectId(0), false, vec![]); amount]
}

/// Ten mana of each colour and ten colorless for `player`.
fn fund(s: &mut GameScenario, player: PlayerId) {
    let pool = [
        ManaType::White,
        ManaType::Blue,
        ManaType::Black,
        ManaType::Red,
        ManaType::Green,
        ManaType::Colorless,
    ]
    .into_iter()
    .flat_map(|kind| mana(kind, 10))
    .collect();
    s.with_mana_pool(player, pool);
}

fn zone(r: &GameRunner, id: ObjectId) -> Zone {
    r.state().objects[&id].zone
}

/// Announce `spell` with no targets to choose and stop with it on the stack.
#[track_caller]
fn announce(r: &mut GameRunner, spell: ObjectId) {
    let card_id = r.state().objects[&spell].card_id;
    r.act(GameAction::CastSpell {
        object_id: spell,
        card_id,
        targets: vec![],
        payment_mode: CastPaymentMode::Auto,
    })
    .expect("cast the spell");
}

#[track_caller]
fn pass(r: &mut GameRunner) {
    r.act(GameAction::PassPriority).expect("pass priority");
}

/// Pass priority until `want` holds.
#[track_caller]
fn pass_until(r: &mut GameRunner, want: impl Fn(&GameRunner) -> bool) {
    for _ in 0..200 {
        if want(r) {
            return;
        }
        match &r.state().waiting_for {
            WaitingFor::Priority { .. } => pass(r),
            WaitingFor::DeclareAttackers { .. } => {
                r.declare_attackers(&[]).expect("no attack");
            }
            WaitingFor::DeclareBlockers { .. } => {
                r.declare_blockers(&[]).expect("no block");
            }
            WaitingFor::DiscardToHandSize { cards, count, .. } => {
                let cards = cards.iter().take(*count).copied().collect();
                r.act(GameAction::SelectCards { cards }).expect("discard");
            }
            other => panic!("unexpected prompt {other:?}"),
        }
    }
    panic!("never reached, at {:?}", r.state().phase);
}

/// Attack `defender` with `attackers`, unblocked, and deal combat damage.
#[track_caller]
fn connect(r: &mut GameRunner, attackers: &[ObjectId], defender: PlayerId) {
    pass_until(r, |r| {
        matches!(r.state().waiting_for, WaitingFor::DeclareAttackers { .. })
    });
    let attacks: Vec<_> = attackers
        .iter()
        .map(|&id| (id, AttackTarget::Player(defender)))
        .collect();
    r.declare_attackers(&attacks).expect("legal attack");
}

fn zero(s: &mut GameScenario, player: PlayerId, name: &str) -> ObjectId {
    s.add_spell_to_hand(player, name, true)
        .with_mana_cost(ManaCost::zero())
        .id()
}

/// Battlefield tokens whose name starts with `name`.
fn tokens_named(r: &GameRunner, name: &str) -> Vec<ObjectId> {
    let state = r.state();
    state
        .battlefield
        .iter()
        .copied()
        .filter(|id| state.objects[id].is_token && state.objects[id].name.starts_with(name))
        .collect()
}

/// The released cards have no confirmed-misparse row. Steel Hellkite's play tests
/// are in `issue_3248_steel_hellkite`.
#[test]
fn the_released_rows_are_gone() {
    let committed = ConfirmedMisparses::committed();
    for key in [
        "arcane lighthouse",
        "arwen, weaver of hope",
        "case of the locked hothouse",
        "case of the lost witness",
        "druid class",
        "enduring courage",
        "enduring innocence",
        "finale of devastation",
        "full throttle",
        "hostage taker",
        "mana drain",
        "mindbreak trap",
        "not dead after all",
        "overlord of the hauntwoods",
        "palantír of orthanc",
        "port razer",
        "rankle, master of pranks",
        "silver shroud costume",
        "smuggler's surprise",
        "steel hellkite",
        "the black gate",
        "trouble in pairs",
        "valgavoth, terror eater",
        "whip of erebos",
    ] {
        assert_eq!(committed.class_of(key), None, "{key}");
    }
}
