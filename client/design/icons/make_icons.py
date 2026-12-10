"""Generate the Command Table grimoire icon set (96x96 SVG, transparent)."""
import os, sys

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

DEFS = """<defs>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#fbeccb"/><stop offset="0.45" stop-color="#e9c46a"/><stop offset="1" stop-color="#a97a26"/>
</linearGradient>
<linearGradient id="ink" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#3d2a66"/><stop offset="1" stop-color="#1a1029"/>
</linearGradient>
<linearGradient id="arc" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#ddd6fe"/><stop offset="1" stop-color="#8b6cf0"/>
</linearGradient>
<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
<stop offset="0" stop-color="#a78bfa" stop-opacity="0.55"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/>
</radialGradient>
</defs>"""

G = 'stroke="url(#gold)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"'
G2 = 'stroke="url(#gold)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"'

def star(cx, cy, r, fill="url(#arc)"):
    k = r * 0.28
    return (f'<path d="M{cx} {cy-r} L{cx+k} {cy-k} L{cx+r} {cy} L{cx+k} {cy+k} L{cx} {cy+r} '
            f'L{cx-k} {cy+k} L{cx-r} {cy} L{cx-k} {cy-k} Z" fill="{fill}"/>')

def spark(cx, cy, r):
    return star(cx, cy, r, "#f7e7bd")

ICONS = {}

# Sanctum (Home): arched tower door with the logo star above
ICONS["sanctum"] = f"""
<circle cx="48" cy="50" r="40" fill="url(#glow)"/>
<path d="M22 86 V44 Q22 18 48 14 Q74 18 74 44 V86 Z" fill="url(#ink)" {G}/>
<path d="M32 86 V52 Q32 34 48 31 Q64 34 64 52 V86" fill="#241838" {G2}/>
<path d="M40 86 V50 M48 86 V46 M56 86 V50" stroke="#5b4690" stroke-width="1.4"/>
<circle cx="57" cy="66" r="2.2" fill="url(#gold)"/>
<path d="M16 86 H80" {G}/>
{star(48, 22, 7)}
<circle cx="48" cy="22" r="1.8" fill="#e9c46a"/>
"""

# Proving Grounds (Play vs AI): crossed swords behind a heater shield
ICONS["proving"] = f"""
<circle cx="48" cy="50" r="40" fill="url(#glow)"/>
<path d="M16 14 L60 58 M80 14 L36 58" stroke="#d8d2e8" stroke-width="4" stroke-linecap="round"/>
<path d="M16 14 L60 58 M80 14 L36 58" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>
<path d="M12 22 L22 12 M74 12 L84 22" {G}/>
<path d="M30 34 H66 V56 Q66 76 48 86 Q30 76 30 56 Z" fill="url(#ink)" {G}/>
<path d="M36 40 H60 V56 Q60 71 48 78 Q36 71 36 56 Z" fill="none" stroke="#5b4690" stroke-width="1.4"/>
{star(48, 57, 13)}
<circle cx="48" cy="57" r="3" fill="#e9c46a"/>
"""

# Summoning Circle (Play online): rune ring, triangle, three player orbs
ICONS["summoning"] = f"""
<circle cx="48" cy="48" r="42" fill="url(#glow)"/>
<circle cx="48" cy="48" r="36" fill="url(#ink)" {G}/>
<circle cx="48" cy="48" r="29" fill="none" stroke="#5b4690" stroke-width="1.4" stroke-dasharray="3 4"/>
<path d="M48 19 L73 62 H23 Z" fill="none" stroke="url(#arc)" stroke-width="2"/>
<path d="M48 77 L23 34 H73 Z" fill="none" stroke="url(#arc)" stroke-width="1.2" opacity="0.6"/>
<circle cx="48" cy="19" r="6" fill="url(#gold)"/>
<circle cx="73" cy="62" r="6" fill="url(#gold)"/>
<circle cx="23" cy="62" r="6" fill="url(#gold)"/>
<circle cx="48" cy="48" r="5" fill="url(#arc)"/>
<path d="M48 8 V12 M88 48 H84 M48 88 V84 M8 48 H12" {G2}/>
"""

# The Unsealing (Draft): card pack with a cracked wax seal and sparks
ICONS["unsealing"] = f"""
<circle cx="48" cy="50" r="40" fill="url(#glow)"/>
<rect x="30" y="16" width="40" height="58" rx="4" transform="rotate(10 50 45)" fill="#241838" {G2}/>
<rect x="24" y="20" width="42" height="62" rx="4" fill="url(#ink)" {G}/>
<path d="M24 32 L30 28 L36 32 L42 28 L48 32 L54 28 L60 32 L66 28" fill="none" {G2}/>
<circle cx="45" cy="54" r="12" fill="#9b2c3c" stroke="#d45a6a" stroke-width="1.6"/>
<path d="M45 44 L42 52 L48 56 L44 64" fill="none" stroke="#3a0d16" stroke-width="2"/>
{star(45, 54, 6, "#f3c1c8")}
{spark(74, 18, 6)}
{spark(80, 34, 3.5)}
{spark(68, 8, 3)}
"""

# Spellbooks (Decks): stacked tomes with clasp, one standing
ICONS["spellbooks"] = f"""
<circle cx="48" cy="52" r="40" fill="url(#glow)"/>
<rect x="14" y="66" width="60" height="14" rx="2" fill="#3a2048" {G}/>
<path d="M18 70 H70 M18 76 H70" stroke="#5b4690" stroke-width="1.2"/>
<rect x="20" y="52" width="54" height="14" rx="2" fill="url(#ink)" {G}/>
<path d="M68 52 V66" {G2}/>
<rect x="56" y="14" width="22" height="66" rx="2" fill="#2d1d4c" {G}/>
<path d="M60 22 H74 M60 72 H74" {G2}/>
{star(67, 40, 8)}
<rect x="24" y="40" width="28" height="12" rx="2" fill="#4a2a3f" {G2}/>
<circle cx="47" cy="46" r="1.8" fill="#e9c46a"/>
"""

# Conclave (Tournaments): laurelled chalice
ICONS["conclave"] = f"""
<circle cx="48" cy="46" r="40" fill="url(#glow)"/>
<path d="M30 16 H66 V30 Q66 50 48 54 Q30 50 30 30 Z" fill="url(#ink)" {G}/>
<path d="M30 22 Q16 22 18 34 Q20 42 32 42 M66 22 Q80 22 78 34 Q76 42 64 42" fill="none" {G2}/>
<path d="M48 54 V66 M36 78 H60 L56 66 H40 Z" fill="url(#gold)" stroke="url(#gold)" stroke-width="1.6" stroke-linejoin="round"/>
{star(48, 33, 10)}
<path d="M14 54 Q12 72 30 84 M82 54 Q84 72 66 84" fill="none" {G2}/>
<path d="M14 60 l6 -2 M14 68 l7 -1 M18 76 l6 0 M82 60 l-6 -2 M82 68 l-7 -1 M78 76 l-6 0" {G2}/>
"""

# Sigil (Profile): hooded mage bust within a seal
ICONS["sigil"] = f"""
<circle cx="48" cy="48" r="42" fill="url(#glow)"/>
<circle cx="48" cy="48" r="36" fill="url(#ink)" {G}/>
<path d="M24 80 Q26 58 36 52 Q30 44 32 34 Q36 18 48 16 Q60 18 64 34 Q66 44 60 52 Q70 58 72 80" fill="#2d1d4c" stroke="#8b6cf0" stroke-width="1.6"/>
<path d="M38 46 Q40 30 48 28 Q56 30 58 46 Q54 52 48 52 Q42 52 38 46 Z" fill="#120a1d"/>
<circle cx="44" cy="42" r="1.6" fill="#ddd6fe"/><circle cx="52" cy="42" r="1.6" fill="#ddd6fe"/>
{star(48, 66, 7, "url(#gold)")}
"""

# Wards (Settings): astrolabe gear with rune ticks
teeth = "".join(
    f'<rect x="45" y="8" width="6" height="9" rx="1.5" fill="url(#gold)" transform="rotate({a} 48 48)"/>'
    for a in range(0, 360, 45))
ICONS["wards"] = f"""
<circle cx="48" cy="48" r="42" fill="url(#glow)"/>
{teeth}
<circle cx="48" cy="48" r="32" fill="url(#ink)" {G}/>
<circle cx="48" cy="48" r="24" fill="none" stroke="#5b4690" stroke-width="1.4"/>
<ellipse cx="48" cy="48" rx="24" ry="9" fill="none" stroke="url(#arc)" stroke-width="1.4" transform="rotate(-30 48 48)"/>
<ellipse cx="48" cy="48" rx="24" ry="9" fill="none" stroke="url(#arc)" stroke-width="1.4" transform="rotate(30 48 48)"/>
{star(48, 48, 11, "url(#gold)")}
"""

# Chronicle (What's New): unrolled scroll with seal
ICONS["chronicle"] = f"""
<circle cx="48" cy="48" r="40" fill="url(#glow)"/>
<path d="M24 18 H70 Q76 18 76 24 V78 H30 Q24 78 24 72 Z" fill="#e8dcc0" {G}/>
<path d="M20 18 Q14 18 14 24 Q14 30 20 30 H28 V24 Q28 18 20 18 Z" fill="#cdbb92" {G2}/>
<path d="M30 78 Q36 78 36 84 Q36 90 30 90 H80 Q86 90 86 84 Q86 78 80 78" fill="#cdbb92" {G2}/>
<path d="M36 32 H66 M36 40 H64 M36 48 H60 M36 56 H62" stroke="#6b5a86" stroke-width="2" stroke-linecap="round"/>
<circle cx="62" cy="68" r="7" fill="#7c3aed" stroke="#a78bfa" stroke-width="1.4"/>
{star(62, 68, 4.5, "#ede9fe")}
"""

# Bookmark (Resume): open book with ribbon and play mark
ICONS["bookmark"] = f"""
<circle cx="48" cy="50" r="40" fill="url(#glow)"/>
<path d="M48 30 Q34 22 12 24 V74 Q34 72 48 80 Q62 72 84 74 V24 Q62 22 48 30 Z" fill="url(#ink)" {G}/>
<path d="M48 30 V80" {G2}/>
<path d="M18 34 Q32 32 42 37 M18 44 Q32 42 42 47 M18 54 Q32 52 42 57" stroke="#5b4690" stroke-width="1.4" fill="none"/>
<path d="M58 14 V46 L64 40 L70 46 V14 Z" fill="#9b2c3c" stroke="#d45a6a" stroke-width="1.4" stroke-linejoin="round"/>
<path d="M56 54 L74 62 L56 70 Z" fill="url(#gold)"/>
"""

# Codex (Card coverage): tome with an all-seeing eye
ICONS["codex"] = f"""
<circle cx="48" cy="48" r="40" fill="url(#glow)"/>
<rect x="20" y="12" width="56" height="72" rx="4" fill="url(#ink)" {G}/>
<path d="M26 12 V84" {G2}/>
<path d="M32 48 Q48 30 66 48 Q48 66 32 48 Z" fill="#120a1d" stroke="url(#arc)" stroke-width="2"/>
<circle cx="49" cy="48" r="7" fill="url(#gold)"/>
<circle cx="49" cy="48" r="2.6" fill="#120a1d"/>
<path d="M49 22 V28 M49 68 V74 M34 28 L37 32 M64 28 L61 32" {G2}/>
"""

# Omens (Metagame): crystal ball with rising bars
ICONS["omens"] = f"""
<circle cx="48" cy="44" r="40" fill="url(#glow)"/>
<circle cx="48" cy="42" r="28" fill="url(#ink)" stroke="url(#arc)" stroke-width="2.4"/>
<rect x="34" y="44" width="6" height="12" rx="1" fill="#8b6cf0"/>
<rect x="44" y="36" width="6" height="20" rx="1" fill="#a78bfa"/>
<rect x="54" y="28" width="6" height="28" rx="1" fill="url(#gold)"/>
<path d="M30 30 Q34 20 44 18" stroke="#ede9fe" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.7"/>
<path d="M30 72 H66 L70 84 H26 Z" fill="url(#gold)" stroke="url(#gold)" stroke-width="1.6" stroke-linejoin="round"/>
<path d="M34 72 Q48 64 62 72" fill="none" {G2}/>
{spark(76, 16, 4)}
"""

for name, body in ICONS.items():
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">'
           f'{DEFS}{body}</svg>')
    with open(os.path.join(OUT, f"{name}.svg"), "w") as f:
        f.write(svg)
print("wrote", len(ICONS))
