"""Pixel sprites for the Wizard Online card set (16x16 figures, 9x9 suit icons).

Palette keys: '.' transparent; S/s/L = suit main/dark/light (recoloured per suit).
"""

PALETTE = {
    'K': '#1d1622',  # outline
    'k': '#f1c9a0', 'h': '#c98f68',  # skin, skin shade
    'W': '#f5f0e6', 'w': '#bdb5aa',  # white, light grey
    'Y': '#f4c542', 'y': '#b8862b',  # gold
    'B': '#8b5a2b', 'b': '#5a3820',  # brown
    'M': '#d3dae2', 'm': '#8592a0',  # metal
    'G': '#8cbf3f', 'g': '#557f22',  # goblin green
    'T': '#8f9c6c', 't': '#5f6b45',  # troll
    'P': '#7a55b0', 'p': '#4c3373',  # purple
    'D': '#3e3650', 'd': '#27212f',  # dark cloth
    'R': '#e0442b', 'O': '#f39a2b',  # red, orange (fire, eyes)
    # added for ranks 14-30 (D-055): natural materials of the high figures
    'N': '#a8a294', 'n': '#6f695f',  # stone
    'F': '#ffe27a',                  # fire yellow, glow
    'Q': '#3aa59c', 'q': '#1f6d68',  # sea teal, water
    'E': '#ece0c0', 'e': '#b3a47c',  # bone, horn
    'C': '#cf985a', 'c': '#94602f',  # lion fur, tan
}

SUITS = {
    # name: (main, dark, light) — chosen to differ in lightness too, not hue alone
    'crimson': ('#c8352a', '#7e1d18', '#ef8a74'),
    'azure':   ('#2f6fd0', '#1b3f80', '#8fb6ef'),
    'verdant': ('#2f8f45', '#1a5428', '#8fd19a'),
    'gold':    ('#e8b231', '#9a6d12', '#f7dc8c'),
}

FIGURES = {
 1: ('Gnome', [
  "................",
  ".......KK.......",
  "......KSSK......",
  "......KSsK......",
  ".....KSSsK......",
  ".....KSSSsK.....",
  "....KSSSSSsK....",
  "...KKKKKKKKKK...",
  "....KkkkkkkK....",
  "....KkKkkKkK....",
  "....KhkkkkhK....",
  "...KWWWkkWWWK...",
  "...KWWWWWWWWK...",
  "....KsWWWWsK....",
  "....KbbKKbbK....",
  "....KKK..KKK....",
 ]),
 2: ('Goblin', [
  "................",
  "................",
  ".....KKKKKK.....",
  ".KK.KGGGGGGK.KK.",
  "KGgKGGGGGGGGKgGK",
  ".KGGGGGGGGGGGGK.",
  "..KGGWKGGWKGGK..",
  "...KGGGGGGGGK...",
  "...KGKWKKWKGK...",
  "....KGGGGGGK....",
  "....KsssssK..KM.",
  "...KGKsssKGK.KM.",
  "...KGKsssKGKKMK.",
  "....KsssssK.KbK.",
  "....KbK.KbK..K..",
  "....KKK.KKK.....",
 ]),
 3: ('Peasant', [
  "............M.M.",
  "....KKKKK...M.M.",
  "...KYYYYYK..MMM.",
  ".KKYYYYYYYKK.b..",
  "KYYYYYYYYYYYKb..",
  ".KKKkkkkkKKK.b..",
  "...KkKkkKkK..b..",
  "...KkkkkkkK..b..",
  "...KkhhhhkK..b..",
  "....KKkkKK..Kb..",
  "...KsSSSSsK.Kk..",
  "..KsSSSSSSsKkb..",
  "..KkKSSSSKKK.b..",
  "...KKSSSSK...b..",
  "....KbKKbK...b..",
  "....KKK.KKK.....",
 ]),
 4: ('Archer', [
  "..............b.",
  ".....KKKKK..W.b.",
  "....KSSSSSK.W..b",
  "...KSSSSSSSKW..b",
  "...KSKkkkKSKW..b",
  "...KSkKkKkSKW..b",
  "...KSkkkkkSKW..b",
  "....KSkhkSK.W..b",
  "...KSSKKKSSKW..b",
  "..KsSSSSSSSsKkkb",
  "..KsKSSSSSKsK..b",
  "..KkKSSSSSK.W..b",
  "...KKsSSSsK.W..b",
  "....KsKKKsK.W..b",
  "....KbK.KbK.W.b.",
  "....KKK.KKK...b.",
 ]),
 5: ('Monk', [
  "................",
  "................",
  "......KKKK......",
  ".....KkkkkK.....",
  "....KbkkkkbK....",
  "....KbKkkKbK....",
  "....KkkkkkkK....",
  ".....KkhhkK.....",
  "....KBBKKBBK....",
  "...KBBBBBBBBK...",
  "..KBBBKkkKBBBK..",
  "..KBBBKkkKBBBK..",
  "..KBSSSSSSSSBK..",
  "..KBBBBBBsBBBK..",
  "..KBBBBBBsBBBK..",
  "..KKKKKKKKKKKK..",
 ]),
 6: ('Witch', [
  ".........KK.....",
  "........KDDK....",
  ".......KDDK.....",
  "......KDDDK.....",
  ".....KDDDDDK....",
  ".....KSSSSSK....",
  "..KKKKKKKKKKKK..",
  "...pKkkkkkkKp...",
  "...pKGKkkGkKp...",
  "...pKkkkkkkKp...",
  "...p.KkkhkK.p...",
  "....KPKKKKPK....",
  "...KPPPSSPPPK...",
  "..KPPPPSSPPPPK..",
  "..KPPPPPPPPPPK..",
  "..KKKKKKKKKKKK..",
 ]),
 7: ('Knight', [
  ".......SS.......",
  "......SSs.......",
  ".....KKKKKK.....",
  "....KMMMMMMK....",
  "....KMMMMMmK....",
  "....KKKKKKKK....",
  "....KMMmMMmK....",
  "....KMMMMMmK....",
  ".....KKKKKK.....",
  "...KMMKSSKMMK...",
  "..KMMKSSSSKMMK..",
  "..KMKSSWWSSKMK..",
  "..KkKSSWWSSKkK..",
  "...KKSSSSSSKK...",
  "....KmmKKmmK....",
  "....KKK..KKK....",
 ]),
 8: ('Crusader', [
  "................",
  ".....KKKKKK.....",
  "....KMMMMMMK....",
  "....KMMSSMMK....",
  "....KKKSSKKK....",
  "....KMMSSMMK....",
  "....KMMMMMmK.M..",
  ".....KKKKKK..M..",
  "...KWWWWWWWWKM..",
  "..KWWWWSSWWWWKM.",
  "..KWWSSSSSSWWKM.",
  "..KkWWWSSWWWKYYY",
  "..KKWWWSSWWWKkY.",
  "...KWWWWWWWWK...",
  "....KmmKKmmK....",
  "....KKK..KKK....",
 ]),
 9: ('Troll', [
  "................",
  "....KKKKKKKK....",
  "...KTTTTTTTTK...",
  "..KTTKTTTTKTTK..",
  "..KTTRKTTKRTTK..",
  "..KTTTTttTTTTK..",
  "..KTWKKKKKKWTK..",
  "...KTTTTTTTTK.bb",
  ".KKsssssssssKbbb",
  "KTTKsssssssKTTbb",
  "KTTKTTTTTTTKTTK.",
  "KTK.KTTTTTK.KTK.",
  ".K..KssssK...K..",
  "....KTTKTTK.....",
  "...KTTK.KTTK....",
  "...KKKK.KKKK....",
 ]),
 10: ('Necromancer', [
  ".WW.............",
  "WKKW..KKKKK.....",
  "WWWW.KDDDDDK....",
  ".WW.KDDDDDDDK...",
  ".b..KDKKKKKDK...",
  ".b..KDKSKSKDK...",
  ".b..KDKKKKKDK...",
  ".b...KDDDDDK....",
  ".bK.KSDDDDDSK...",
  ".bKKDSDDDDDSDK..",
  ".bkKDDSDDDSDDK..",
  ".b.KDDDSSSDDDK..",
  ".b.KDDDDDDDDDK..",
  ".b.KDDDDdDDDDK..",
  ".b.KDDDDdDDDDK..",
  ".b.KKKKKKKKKKK..",
 ]),
 11: ('Queen', [
  "................",
  ".....Y.Y.Y......",
  ".....YYYYY......",
  "....KySYSyK.....",
  "....KBBBBBK.....",
  "...KBkkkkkBK....",
  "...KBkKkKkBK....",
  "...KBkkkkkBK....",
  "...KBBkSkBBK....",
  "...KBKKkKKBK....",
  "..KBKSSSSSKBK...",
  "..KBKSSYSSKBK...",
  "...KSSSSSSSK....",
  "..KSSSSSSSSSK...",
  ".KSSSSSSSSSSSK..",
  ".KKKKKKKKKKKKK..",
 ]),
 12: ('King', [
  "....Y..Y..Y.....",
  "....YYYYYYY.....",
  "...KYSYYYSYK....",
  "...KYYYYYYYK....",
  "...KkkkkkkkK....",
  "...KkKkkkKkK....",
  "...KkkkhkkkK....",
  "...KWWkkkWWK....",
  "..KWWWWWWWWWK...",
  "..KWWWWWWWWWK...",
  ".KWKWWWWWWWKWK..",
  ".KSKKWWWWWKKSK..",
  ".KSSSSSYSSSSSK..",
  ".KSSSSSYSSSSSK..",
  ".KsSSSSYSSSSsK..",
  ".KKKKKKKKKKKKK..",
 ]),
 13: ('Dragon', [
  "...K..K.........",
  "..KsKKsK...KK...",
  "..KSSSSK..KSsK..",
  ".KSSSKYK.KSsssK.",
  "KSSSSSSSKKSsKssK",
  "KKWKWKSSSKSsKssK",
  "RYOYOKSSKKSssKsK",
  ".KWKWKSSSKKsssK.",
  "..KKKKSSSSKssK..",
  "....KKSSSSSKK...",
  "....KSSSSSSSK...",
  "...KSSKSSSSSSK..",
  "..KSSKSSSSKSSSK.",
  "..KSKKSSKKKKSSSK",
  ".KWK.KWK...KKSK.",
  ".............K..",
 ]),
}

# Ranks 14-30 (D01) live in their own file.
from figures_high import FIGURES_HIGH  # noqa: E402
FIGURES.update(FIGURES_HIGH)

SPECIALS = {
 'wizard': ('Sorcerer', [
  "........KK......",
  ".......KPPK.....",
  "......KPPPK..Y..",
  "......KPYPK.YYY.",
  ".....KPPPPPK.Y..",
  ".....KPPPPPK....",
  "....KPPPYPPPK...",
  "....KPPPPPPPK...",
  "...KPPPPPPPPPK..",
  "..KKKKKKKKKKKKK.",
  ".KYYYYYYYYYYYYYK",
  "..KKKKKKKKKKKKK.",
  ".....KkkkkK.....",
  ".....KkKKkK.....",
  "....KWWWWWWK....",
  ".....KWWWWK.....",
 ]),
 'jester': ('Jester', [
  ".Y............Y.",
  "KYK..........KYK",
  ".KRK...KK...KPK.",
  "..KRRK.KYK.KPPK.",
  "..KRRRKYYKPPPK..",
  "...KRRRKKPPPK...",
  "...KKKKKKKKKK...",
  "....KkkkkkkK....",
  "....KkKkkKkK....",
  "....KkkkkkkK....",
  "....KkRRRRkK....",
  ".....KkkkkK.....",
  "...KYKKKKKKYK...",
  "..KRRRPPPRRRPK..",
  "..KRRRPPPRRRPK..",
  "..KKKKKKKKKKKK..",
 ]),
}

SUIT_ICONS = {
 'crimson': ('Sword', [
  ".......KK",
  "......KMK",
  ".....KMK.",
  "....KMK..",
  "KS.KMK...",
  ".KSMK....",
  "..KSS....",
  ".KbKSK...",
  "KbK..K...",
 ]),
 'azure': ('Shield', [
  "KKKKKKKKK",
  "KSSSWSSSK",
  "KSSSWSSSK",
  "KWWWWWWWK",
  "KSSSWSSSK",
  ".KSSWSSK.",
  ".KSSWSSK.",
  "..KSSSK..",
  "...KKK...",
 ]),
 'verdant': ('Leaf', [
  "......KK.",
  "....KKSK.",
  "...KSSSK.",
  "..KSSLSK.",
  ".KSSLSSK.",
  ".KSLSSK..",
  ".KLSKK...",
  ".bKK.....",
  "b........",
 ]),
 'gold': ('Crown', [
  ".........",
  "K...K...K",
  "KK.KSK.KK",
  "KSKSSSKSK",
  "KSSSSSSSK",
  "KSSLSLSSK",
  "KSSSSSSSK",
  "KKKKKKKKK",
  ".........",
 ]),
}

# Card-back emblem: crossed swords over a shield
EMBLEM = [
 "K..............K",
 "WK............KW",
 ".WK..........KW.",
 "..WK.KKKKKK.KW..",
 "...WKYYYYYYKW...",
 "....KYYYYYyK....",
 "....KYYyyYyK....",
 "....KYyYYyyK....",
 "....KYyYYyyK....",
 "....KYYyyYyK....",
 ".....KYYYyK.....",
 "......KYyK......",
 "..KK.W.KK.W.KK..",
 "..KYWK....KWYK..",
 ".KYK........KYK.",
 ".KK..........KK.",
]


def check():
    for group in (FIGURES, SPECIALS, SUIT_ICONS):
        for key, (name, rows) in group.items():
            n = len(rows[0])
            assert all(len(r) == n for r in rows), (key, name, [len(r) for r in rows])
            assert len(rows) == n, (key, name, len(rows))
    assert all(len(r) == 16 for r in EMBLEM) and len(EMBLEM) == 16


def colour(ch, suit):
    main, dark, light = SUITS[suit]
    return {'S': main, 's': dark, 'L': light}.get(ch) or PALETTE.get(ch)


def centred(rows):
    """Shift a sprite horizontally so its bounding box is centred."""
    cols = [x for r in rows for x, c in enumerate(r) if c != '.']
    if not cols:
        return rows
    w = len(rows[0])
    left, right = min(cols), max(cols)
    shift = ((w - 1 - right) - left) // 2
    if shift == 0:
        return rows
    out = []
    for r in rows:
        r2 = ['.'] * w
        for x, c in enumerate(r):
            if c != '.' and 0 <= x + shift < w:
                r2[x + shift] = c
        out.append(''.join(r2))
    return out


def svg(rows, suit, size=None, label=None):
    """Inline SVG: one <path> per colour, crisp pixels."""
    n = len(rows[0])
    by_colour = {}
    for y, r in enumerate(rows):
        x = 0
        while x < n:
            c = r[x]
            if c == '.':
                x += 1
                continue
            run = 1
            while x + run < n and r[x + run] == c:
                run += 1
            by_colour.setdefault(colour(c, suit), []).append(f"M{x} {y}h{run}v1h-{run}z")
            x += run
    paths = ''.join(f'<path fill="{col}" d="{"".join(d)}"></path>' for col, d in by_colour.items())
    dims = f' width="{size}" height="{size}"' if size else ''
    aria = f' role="img" aria-label="{label}"' if label else ' aria-hidden="true"'
    return (f'<svg viewBox="0 0 {n} {n}"{dims} shape-rendering="crispEdges"{aria} '
            f'style="display: block; image-rendering: pixelated">{paths}</svg>')


check()
