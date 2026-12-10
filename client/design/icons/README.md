# Grimoire section icons

Source art for the PNGs in `client/public/icons/sections/`. Each SVG is drawn on a
96×96 grid in gold leaf over arcane violet, built on the star from the logo.

| SVG | Shipped as | Section |
|---|---|---|
| `sanctum.svg` | `home.png` | The Sanctum · Home |
| `proving.svg` | `play.png` | Proving Grounds · Play vs AI |
| `summoning.svg` | `online.png` | Summoning Circle · Online |
| `unsealing.svg` | `draft.png` | The Unsealing · Draft |
| `spellbooks.svg` | `decks.png` | Spellbooks · Decks |
| `conclave.svg` | `tournament.png` | The Conclave · Tournaments |
| `bookmark.svg` | `resume.png` | Bookmark · Resume game |
| `codex.svg` | `coverage.png` | The Codex · Card coverage |
| `omens.svg` | `metagame.png` | Omens · Metagame |
| `chronicle.svg` | `whats-new.png` | The Chronicle · What's new |
| `sigil.svg` | (not shipped yet) | Your Sigil · Profile |
| `wards.svg` | `settings.png` | Wards · Settings |

To change an icon, edit `make_icons.py` (or the SVG directly), then re-render at
384 px, which stays sharp at the largest on-screen size (128 CSS px at 3×):

```bash
python3 make_icons.py .
rsvg-convert -w 384 -h 384 sanctum.svg -o ../../public/icons/sections/home.png
```
