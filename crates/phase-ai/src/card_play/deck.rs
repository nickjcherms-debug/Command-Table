//! The test deck the nightly card play check plays a card from.

use engine::database::CardDatabase;
use engine::game::deck_loading::PlayerDeckList;
use engine::types::mana::ManaColor;

/// Copies of the card under test in each 60-card deck.
pub const COPIES: usize = 8;
const LANDS: usize = 24;
const DECK_SIZE: usize = 60;

/// Vanilla creatures that fill the deck: one per colour, plus a colourless one.
pub const FILLER: [&str; 6] = [
    "Savannah Lions",
    "Wind Drake",
    "Walking Corpse",
    "Raging Goblin",
    "Grizzly Bears",
    "Ornithopter",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DeckError {
    NotInDatabase,
}

fn basic_land(color: ManaColor) -> &'static str {
    match color {
        ManaColor::White => "Plains",
        ManaColor::Blue => "Island",
        ManaColor::Black => "Swamp",
        ManaColor::Red => "Mountain",
        ManaColor::Green => "Forest",
    }
}

fn filler(color: ManaColor) -> &'static str {
    match color {
        ManaColor::White => FILLER[0],
        ManaColor::Blue => FILLER[1],
        ManaColor::Black => FILLER[2],
        ManaColor::Red => FILLER[3],
        ManaColor::Green => FILLER[4],
    }
}

/// 8 copies of `card`, 24 basic lands of its colours and vanilla creatures of
/// its colours to 60. A colourless card gets Wastes and Ornithopters.
pub fn test_deck(db: &CardDatabase, card: &str) -> Result<PlayerDeckList, DeckError> {
    let face = db.get_face_by_name(card).ok_or(DeckError::NotInDatabase)?;
    let colors = &face.color_identity;
    let (lands, fillers): (Vec<&str>, Vec<&str>) = if colors.is_empty() {
        (vec!["Wastes"], vec![FILLER[5]])
    } else {
        (
            colors.iter().copied().map(basic_land).collect(),
            colors.iter().copied().map(filler).collect(),
        )
    };
    let mut main_deck: Vec<String> = std::iter::repeat_n(face.name.clone(), COPIES).collect();
    main_deck.extend((0..LANDS).map(|i| lands[i % lands.len()].to_string()));
    let rest = DECK_SIZE - main_deck.len();
    main_deck.extend((0..rest).map(|i| fillers[i % fillers.len()].to_string()));
    Ok(PlayerDeckList {
        main_deck,
        ..Default::default()
    })
}
