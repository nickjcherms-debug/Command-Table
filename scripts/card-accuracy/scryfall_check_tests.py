"""Self-check for scryfall-check.py: python3 scripts/card-accuracy/scryfall_check_tests.py"""

import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("sc", Path(__file__).with_name("scryfall-check.py"))
sc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sc)

LEGAL = {"commander": "legal"}
scryfall = [
    {"name": "Same", "oracle_text": "+1: Draw a card.", "legalities": LEGAL, "edhrec_rank": 5},
    {"name": "Drifted", "oracle_text": "Draw two cards.", "legalities": LEGAL, "edhrec_rank": 1},
    {"name": "Banned", "oracle_text": "x", "legalities": {"commander": "banned"}},
    {"name": "Commit // Memory", "layout": "split", "legalities": LEGAL, "edhrec_rank": 9,
     "card_faces": [{"name": "Commit", "oracle_text": "Put it back."},
                    {"name": "Memory", "oracle_text": "Aftermath (Graveyard only.)\nWheel."}]},
]
card_data = {
    "same": {"oracle_text": "[+1]: Draw a card."},
    "drifted": {"oracle_text": "Draw a card."},
    "commit": {"oracle_text": "Put it back."},
}
coverage = {"cards": [
    {"card_name": "Drifted", "supported": False, "gap_details": [{"handler": "Misparse:x", "source_text": "Draw"}]},
    {"card_name": "Same", "supported": True},
    {"card_name": "Banned", "supported": False, "gap_details": []},
]}
decks = {"drifted": {"Deck A"}}

r = sc.check(scryfall, card_data, coverage, decks)
assert r["commander_legal_cards"] == 3, r
assert r["faces_matched"] == 2, r  # loyalty brackets are formatting, not drift
assert [m["face"] for m in r["missing"]] == ["Memory"], r
assert [d["face"] for d in r["drift"]] == ["Drifted"], r
assert r["flagged_count"] == 1 and r["flagged_by_reason"] == [("Misparse:x", 1)], r  # banned card ignored
assert r["flagged_in_decks"][0]["decks"] == ["Deck A"], r
assert sc.normalize("Flying (It can't be blocked.)  ") == "Flying", sc.normalize("Flying (x)")
assert "Missing faces" in sc.summary(r)
print("scryfall-check self-test: ok")
