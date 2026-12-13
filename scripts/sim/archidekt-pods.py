#!/usr/bin/env python3
"""Turn an Archidekt user's public Commander decks into ai-commander pod feeds.

Usage: archidekt-pods.py <archidekt-username> <out-dir> [--pod-size 4]

Writes <out-dir>/pod-N.json (each a Commander feed with `pod-size` decks, the
shape crates/phase-ai/src/pod/feed.rs reads: decks[].commander + decks[].main)
and prints one line per pod. Decks rotate so every deck sits in at least one
pod; the last pod is filled from the start of the list.
"""
import json, sys, urllib.request, pathlib

API = "https://archidekt.com/api"
COMMANDER_FORMAT = 3  # Archidekt's deckFormat id for Commander/EDH


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "commandtable-sim/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def feed_deck(deck):
    # A "Sideboard"/"Maybeboard" category is never part of the 100 cards, even
    # when the deck owner has it flagged "included in deck" on Archidekt.
    included = {
        c["name"] for c in deck.get("categories", [])
        if c.get("includedInDeck") and c["name"].lower() not in ("sideboard", "maybeboard")
    }
    commander, counts = [], {}
    for entry in deck["cards"]:
        cats = entry.get("categories") or []
        if any(c.lower() in ("sideboard", "maybeboard") for c in cats):
            continue  # a sideboard card also tagged e.g. "Ramp" is still sideboard
        if cats and not any(c in included for c in cats):
            continue  # a category not counted in the deck
        # The engine's card database is keyed by face name; a "Front // Back"
        # double-faced card is found by its front face.
        name = entry["card"]["oracleCard"]["name"].split(" // ")[0]
        counts[name] = counts.get(name, 0) + entry.get("quantity", 1)
        if "Commander" in cats and name not in commander:
            commander.append(name)
    return {
        "name": deck["name"],
        "author": deck.get("owner", {}).get("username", ""),
        "commander": commander,
        "main": [{"count": n, "name": name} for name, n in sorted(counts.items())],
        "sideboard": [],
    }


def main():
    args = sys.argv[1:]
    if len(args) < 2:
        sys.exit(__doc__)
    user, out = args[0], pathlib.Path(args[1])
    size = int(args[args.index("--pod-size") + 1]) if "--pod-size" in args else 4
    listing = get(f"{API}/decks/v3/?ownerUsername={user}&pageSize=100")["results"]
    decks = []
    for item in listing:
        if item.get("deckFormat") != COMMANDER_FORMAT:
            continue
        d = feed_deck(get(f"{API}/decks/{item['id']}/"))
        if d["commander"]:
            decks.append(d)
    if len(decks) < size:
        sys.exit(f"need at least {size} Commander decks with a commander, found {len(decks)}")
    out.mkdir(parents=True, exist_ok=True)
    pods = [decks[i:i + size] for i in range(0, len(decks), size)]
    if len(pods[-1]) < size:
        pods[-1] += decks[: size - len(pods[-1])]
    for n, pod in enumerate(pods, 1):
        feed = {"id": f"sim-pod-{n}", "name": f"Sim pod {n}", "format": "Commander",
                "version": 1, "source": f"archidekt:{user}", "decks": pod}
        (out / f"pod-{n}.json").write_text(json.dumps(feed, indent=1))
        print(f"pod-{n}: " + " | ".join(f"{d['name']} ({d['commander'][0]}, {sum(e['count'] for e in d['main'])} cards)" for d in pod))


if __name__ == "__main__":
    main()
