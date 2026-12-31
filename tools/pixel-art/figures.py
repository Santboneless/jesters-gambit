"""The bosses as they are (D-204): not on a card, and not a card in another colour. Everybody has colours, clothes and things
of their own; only the joints are the card's, so that every move of apps/web/src/art/moves.ts still fits.

Used by bosses.py (the Old Kingdom) and bosses_clockwork.py (the Clockwork Court):

    @boss('goblin', like=2, dye={'suit': 'plum', 'hat:brown': 'dark'})   # begins with card 2, in other materials
    def _(a):
        a.part('head'); a.p(...)       # goes on with a part of the card, on top of what is there
        a.wipe('coin')                 # a part that is drawn anew from nothing (its joint stays)
        a.part('patch', 16, 8, on='head')   # a new part; it moves with the one it is on

`dye`: material -> material, or 'part:material' -> material for one part only. No suit colour may be left at the end: a figure has
the same colours everywhere. `kit.ramp('plum', '#..', ... 5 tones)` makes a new material.
Look at it: python3 tools/pixel-art/figures.py out.png goblin,queen 6 [clockwork]   (left the card, right the figure)
Write it:   python3 tools/pixel-art/export_bosses.py [clockwork]"""
import numpy as np
import kit
from kit import Art, H, LET, SUIT_LETTERS, TONE, W

def wipe(s, *names):
    """Empties parts, to draw them anew; the last one named is the one drawn on now."""
    for n in names:
        s.part(n); q = s.parts[n]; q['g'][:] = '.'; q['glow'][:] = False; q['bg'][:] = False
def drop(s, name):
    """Takes a part away. Nothing may hang on it."""
    assert not [n for n, q in s.parts.items() if q['on'] == name], name; del s.parts[name]
def behind(s, name, other):
    """Puts a part behind another one: what comes first is drawn first."""
    q = s.parts.pop(name); items = list(s.parts.items()); i = [n for n, _ in items].index(other); items.insert(i, (name, q)); s.parts = dict(items)
Art.wipe, Art.drop, Art.behind = wipe, drop, behind

def dyed(a, dye):
    for n, q in a.parts.items():
        to = {**{k: v for k, v in dye.items() if ':' not in k}, **{k.split(':')[1]: v for k, v in dye.items() if k.startswith(n+':')}}
        table = {c: LET[to[m], min(t, 4)] for c, (m, t) in TONE.items() if m in to}
        if table: q['g'][:] = np.vectorize(lambda c: table.get(c, c))(q['g'])

def cast(FN):
    """The register of one theme: (FIGURE, boss)."""
    FIGURE = {}
    def boss(id, like=None, dye=None):
        def w(fn):
            a = Art()
            if like is not None: FN[like](a)
            dyed(a, {'suit': 'purple', **(dye or {})}); fn(a); parts = a.out()
            left = {p['name'] for p in parts for r in p['rows'] for c in r if c in SUIT_LETTERS}
            assert not left, f'{id}: suit colours are left on {left}'
            FIGURE[id] = dict(like=like, parts=parts); return fn
        return w
    return FIGURE, boss

if __name__ == '__main__':
    import sys
    from PIL import Image
    args = sys.argv[1:]; theme = 'clockwork' if 'clockwork' in args else 'medieval'; sys.argv[1:] = ['x', 'x', '1', theme]
    if theme == 'clockwork': import bosses_clockwork as B
    else: import bosses as B
    import preview
    out, want, z = args[0], args[1] if len(args) > 1 else 'all', int(args[2]) if len(args) > 2 else 5
    ids = [i for i in B.FIGURE if want == 'all' or i in want.split(',')]; rgb = lambda h: tuple(int(h[j:j+2], 16) for j in (1, 3, 5)); w = kit.W+52; n = min(len(ids), 4)
    im = Image.new('RGB', (n*w, ((len(ids)-1)//n+1)*(kit.H+4)), '#4b5a52')
    for i, k in enumerate(ids):
        x0, y0 = i % n*w, i//n*(kit.H+4); im.paste(preview.card(B.FIGURE[k]['like'], 'crimson'), (x0+2, y0+2)); 
        for p in B.FIGURE[k]['parts']:
            if p['alt']: continue
            for y, r in enumerate(p['rows']):
                for x, c in enumerate(r):
                    if c != '.': im.putpixel((x0+52+p['x0']+x, y0+p['y0']+y), rgb(kit.PAL[c]))
    im = im.resize((im.width*z, im.height*z), 0); im.save(out); print(out, im.size)
