//! `card-play`: the nightly card play check for Magic.
//!
//! Usage: card-play --cards <tonight.json> --db <card-data.json> --out <results.jsonl> [--snapshots <dir>]
//!
//! Reads the `mtg` entries of the night's list (scripts/card-play/select.mjs),
//! plays each card in seeded AI games and writes one JSON line per card.

use std::io::Write;
use std::path::PathBuf;

use engine::database::CardDatabase;
use phase_ai::card_play::{play_card, PlayOptions};
use serde::Deserialize;

#[derive(Deserialize)]
struct Entry {
    game: String,
    card: String,
}

fn arg(args: &[String], flag: &str) -> Option<PathBuf> {
    args.iter()
        .position(|a| a == flag)
        .and_then(|i| args.get(i + 1))
        .map(PathBuf::from)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (Some(cards), Some(db_path), Some(out)) = (
        arg(&args, "--cards"),
        arg(&args, "--db"),
        arg(&args, "--out"),
    ) else {
        eprintln!("usage: card-play --cards <tonight.json> --db <card-data.json> --out <results.jsonl> [--snapshots <dir>]");
        std::process::exit(2);
    };
    let entries: Vec<Entry> =
        serde_json::from_str(&std::fs::read_to_string(&cards).expect("read --cards"))
            .expect("parse --cards");
    let db = CardDatabase::from_export(&db_path).expect("load --db");
    let opts = PlayOptions {
        snapshot_dir: arg(&args, "--snapshots"),
        ..PlayOptions::default()
    };
    let mut file = std::fs::File::create(&out).expect("create --out");
    for entry in entries.iter().filter(|e| e.game == "mtg") {
        let result = play_card(&db, &entry.card, &opts);
        eprintln!("card-play: {} -> {:?}", result.card, result.status);
        writeln!(
            file,
            "{}",
            serde_json::to_string(&result).expect("serialize")
        )
        .expect("write --out");
    }
}
