#!/usr/bin/env python3
"""Check CommandTable's card data against Scryfall's Oracle text.

For every Commander-legal card on Scryfall (each face of multi-face cards):
  * missing  - the engine has no card-data entry for the face
  * drift    - the engine's stored Oracle text differs from Scryfall's
  * flagged  - coverage-data marks the card unsupported, ranked by EDHREC
               popularity and grouped by the gap reason (e.g. Misparse:...)
Optional --decks feeds (decks[].commander + decks[].main, the ai-commander
pod-feed shape) add the flagged cards that appear in those decks.

Writes report.json and summary.md into --out. Never fails on findings; the
report is the output.

Scryfall's bulk-data endpoint is used, with the User-Agent and Accept headers
its API guidelines ask for. It serves either `download_uri` (JSON array) or
`jsonl_download_uri` (gzipped JSON lines); both are handled.
"""

import argparse
import collections
import gzip
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

BULK_URL = "https://api.scryfall.com/bulk-data/oracle-cards"
HEADERS = {
    "User-Agent": "commandtable-card-check/1.0 (+https://github.com/nickjcherms-debug/Command-Table)",
    "Accept": "application/json",
}

# MTGJSON writes loyalty costs as "[+1]:"; Scryfall writes "+1:".
LOYALTY = re.compile(r"\[([+−-]?(?:\d+|X))\]:")
# Reminder text has no rules force (CR 207.2), so it is not drift.
REMINDER = re.compile(r"\([^()]*\)")


def normalize(text):
    text = LOYALTY.sub(r"\1:", text or "")
    text = REMINDER.sub("", text)
    return " ".join(text.split())


def fetch(url, attempts=5):
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=120) as r:
                return r.read()
        except Exception as err:  # throttles and resets are transient
            if attempt == attempts - 1:
                raise
            print(f"scryfall: {err}; retrying", file=sys.stderr)
            time.sleep(2 * (attempt + 1))


def load_scryfall(path):
    if path:
        raw = Path(path).read_bytes()
    else:
        meta = json.loads(fetch(BULK_URL))
        raw = fetch(meta.get("jsonl_download_uri") or meta["download_uri"])
    if raw[:2] == b"\x1f\x8b":
        raw = gzip.decompress(raw)
    text = raw.decode("utf-8").lstrip()
    if text.startswith("["):
        return json.loads(text)
    return [json.loads(line) for line in text.splitlines() if line.strip()]


def faces(card):
    return card.get("card_faces") or [card]


def deck_names(paths):
    names = collections.defaultdict(set)
    for path in paths:
        for deck in json.loads(Path(path).read_text()).get("decks", []):
            label = deck.get("name") or Path(path).stem
            for name in deck.get("commander", []):
                names[name.split(" // ")[0].lower()].add(label)
            for entry in deck.get("main", []):
                names[entry["name"].split(" // ")[0].lower()].add(label)
    return names


def check(scryfall, card_data, coverage=None, decks=None):
    legal = [c for c in scryfall if c.get("legalities", {}).get("commander") == "legal"]
    missing, drift, matched = [], [], 0
    for card in legal:
        for face in faces(card):
            entry = card_data.get(face["name"].lower())
            if entry is None:
                missing.append({"face": face["name"], "card": card["name"], "layout": card.get("layout")})
            elif normalize(entry.get("oracle_text")) == normalize(face.get("oracle_text")):
                matched += 1
            else:
                drift.append({
                    "face": face["name"],
                    "card": card["name"],
                    "scryfall": face.get("oracle_text"),
                    "engine": entry.get("oracle_text"),
                })

    flagged, by_reason, in_decks = [], collections.Counter(), []
    if coverage is not None:
        rank = {}
        for card in legal:
            for name in {card["name"].lower(), *(f["name"].lower() for f in faces(card))}:
                rank[name] = card
        for cov in coverage.get("cards", []):
            card = rank.get(cov.get("card_name", "").lower())
            if card is None or cov.get("supported"):
                continue
            reasons = sorted({g.get("handler", "unknown") for g in cov.get("gap_details", [])}) or ["unknown"]
            by_reason.update(reasons)
            flagged.append({
                "name": cov["card_name"],
                "edhrec_rank": card.get("edhrec_rank"),
                "reasons": reasons,
                "gaps": [g.get("source_text") for g in cov.get("gap_details", [])],
                "oracle_text": card.get("oracle_text") or " // ".join(f.get("oracle_text", "") for f in faces(card)),
            })
        flagged.sort(key=lambda f: (f["edhrec_rank"] is None, f["edhrec_rank"] or 0, f["name"]))
        for item in flagged:
            item["decks"] = sorted((decks or {}).get(item["name"].lower(), ()))
        in_decks = [f for f in flagged if f["decks"]]

    return {
        "commander_legal_cards": len(legal),
        "faces_matched": matched,
        "missing": missing,
        "drift": drift,
        "flagged_count": len(flagged),
        "flagged_by_reason": by_reason.most_common(),
        "flagged_in_decks": in_decks,
        "flagged_top": flagged[:200],
    }


def summary(report):
    out = [
        "# Card accuracy check against Scryfall",
        "",
        f"- Commander-legal cards: **{report['commander_legal_cards']}**",
        f"- Faces whose text matches Scryfall: **{report['faces_matched']}**",
        f"- Faces missing from card data: **{len(report['missing'])}**",
        f"- Faces whose text differs from Scryfall: **{len(report['drift'])}**",
        f"- Cards the coverage audit flags as unsupported: **{report['flagged_count']}**",
        "",
    ]
    if report["missing"]:
        out += ["## Missing faces", ""] + [f"- {m['face']} ({m['card']}, {m['layout']})" for m in report["missing"][:100]] + [""]
    if report["drift"]:
        out += ["## Text differs from Scryfall", ""] + [f"- **{d['face']}**: Scryfall `{normalize(d['scryfall'])[:160]}` / engine `{normalize(d['engine'])[:160]}`" for d in report["drift"][:100]] + [""]
    if report["flagged_by_reason"]:
        out += ["## Unsupported cards by reason", "", "| Reason | Cards |", "|---|---|"]
        out += [f"| {reason} | {n} |" for reason, n in report["flagged_by_reason"][:30]] + [""]
    if report["flagged_in_decks"]:
        out += ["## Unsupported cards in the simulated decks", ""]
        out += [f"- **{f['name']}** ({', '.join(f['reasons'])}): {', '.join(f['decks'])}" for f in report["flagged_in_decks"]] + [""]
    if report["flagged_top"]:
        out += ["## Most-played unsupported cards", ""]
        out += [f"{i}. **{f['name']}** (EDHREC #{f['edhrec_rank']}): {', '.join(f['reasons'])}" for i, f in enumerate(report["flagged_top"][:50], 1)]
    return "\n".join(out) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--card-data", required=True)
    ap.add_argument("--coverage")
    ap.add_argument("--scryfall", help="local oracle-cards bulk file (.json, .jsonl or .gz); default: download")
    ap.add_argument("--decks", nargs="*", default=[], help="pod feed JSON files")
    ap.add_argument("--out", default="card-accuracy")
    args = ap.parse_args()

    report = check(
        load_scryfall(args.scryfall),
        json.loads(Path(args.card_data).read_text()),
        json.loads(Path(args.coverage).read_text()) if args.coverage else None,
        deck_names(args.decks),
    )
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    (out / "summary.md").write_text(summary(report))
    print(summary(report))


if __name__ == "__main__":
    main()
