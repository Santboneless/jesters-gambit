"""The pictures in the story book (D-205): 136x96 pixels each, drawn with the tools of scenes.py, in pixel coordinates.

    @place('goblin', stand=(78, 96), air='leaves')
    def _(s, f):    # s: the picture, filled completely. f: what stands in FRONT of the boss (empty to begin with)
        s.sky(('water', 1), ('red', 3)); s.f(el(20, 30, 8), 'gold', 3); f.p(re(0, 86, 136, 96), 'brown', d=2)

`stand`: where the boss of the place stands: the middle of the figure, and the row where it is cut off (its feet are never seen,
so that is the picture's lower edge or lower, or the front hides it). None: nobody stands there. A figure is about 48 wide and 60 high.
`cast`: others in the picture, behind the boss and before the front: (who, x, y) or (who, x, y, True) for looking the other way;
who: a boss's id, or a number for a card's character (1 Gnome, 3 Peasant, 4 Archer, 5 Monk, 7 Knight, 9 Troll, 10 Necromancer …).
`air`: what moves in the picture: 'leaves', 'snow', 'rain', 'embers', 'dust', 'stars', 'steam', 'bubbles', 'fireflies', 'petals', or None.
`lights`: (x, y, radius) of warm lights that breathe slowly (candles, lamps, windows).

The colours are the picture's own: the materials of kit.RAMPS and those made with kit.ramp; the suit's tones and the 'air' aren't allowed.
Look at it: python3 tools/pixel-art/places_kit.py out.png goblin,by 5 [clockwork]      Write it: python3 tools/pixel-art/export_places.py [clockwork]"""
import numpy as np
import kit, scenes
OLD = (scenes.W, scenes.H)
def big():
    """From here on the tools of scenes.py draw on 136x96. (After its own scenes were made.)"""
    import sys
    for n in ('scenes', 'clockwork_scenes', 'clockwork_machines_scenes', 'clockwork_powers_scenes'):
        if n in sys.modules: sys.modules[n].W, sys.modules[n].H = 136, 96
W, H = 136, 96
IDS = ['world0', 'world1', 'begin0', 'begin1', 'begin2', 'goblin', 'golem', 'giant', 'queen', 'witch', 'hydra', 'dragon', 'kraken', 'crusader', 'basilisk', 'sphinx', 'demon', 'king', 'siren', 'lich', 'jester', 'wizard', 'by', 'end0', 'end1', 'end2']
AIR = (None, 'leaves', 'snow', 'rain', 'embers', 'dust', 'stars', 'steam', 'bubbles', 'fireflies', 'petals')
class Place(scenes.Scene):
    def sky(s, *tones, y0=0, y1=H, mat='water', mask=None): super().sky(*tones, y0=y0, y1=y1, mat=mat, mask=mask)
    def out(s, whole=True): assert not whole or not (s.g == '.').any(), 'the picture has holes'; return [''.join(r) for r in s.g]
def gallery():
    PLACE = {}
    def place(id, stand=(68, 96), air=None, lights=(), cast=()):
        assert id in IDS and air in AIR
        def w(fn):
            big(); n = IDS.index(id); s, f = Place(900+n), Place(950+n); fn(s, f); back, front = s.out(), f.out(False)
            left = {c for r in back+front for c in r if c in kit.SUIT_LETTERS}; assert not left, f"{id}: tones of the suit or the 'air' are left"
            PLACE[id] = dict(back=back, front=front if any(c != '.' for r in front for c in r) else None, stand=stand, air=air, lights=list(lights), cast=[tuple(c) for c in cast]); return fn
        return w
    return PLACE, place

if __name__ == '__main__':
    import sys
    from PIL import Image
    args = sys.argv[1:]; clock = 'clockwork' in args; sys.path.insert(0, '.')
    import characters, clockwork
    if clock: import places_clockwork as P, bosses_clockwork as B
    else: import places as P, bosses as B
    FIG = {**characters.FIG, **(clockwork.FIG if clock else {})}
    out, want, z = args[0], args[1] if len(args) > 1 else 'all', int(args[2]) if len(args) > 2 else 4
    ids = [i for i in IDS if i in P.PLACE and (want == 'all' or i in want.split(','))]; rgb = lambda h: tuple(int(h[j:j+2], 16) for j in (1, 3, 5)); n = min(3 if len(ids) > 4 else 2, len(ids))
    pal = {c: rgb(h) for c, h in {**kit.PAL, **kit.suit_tones('#2f8f45', '#1a5428', '#8fd19a', '#d4ead7')}.items()}
    im = Image.new('RGB', (n*(W+4), ((len(ids)-1)//n+1)*(H+4)), '#222')
    for i, k in enumerate(ids):
        q = P.PLACE[k]; t = Image.new('RGB', (W, H))
        def rows(rs, x0=0, y0=0, flip=None):
            for y, r in enumerate(rs):
                for x, c in enumerate(r):
                    X = x0+x if flip is None else 2*flip-(x0+x)-1
                    if c != '.' and 0 <= X < W and 0 <= y0+y < H: t.putpixel((X, y0+y), pal[c])
        rows(q['back'])
        for who, x, y, *mirror in [*q['cast'], *([(k, *q['stand'])] if q['stand'] and k in B.FIGURE else [])]:
            parts = B.FIGURE[who]['parts'] if who in B.FIGURE else FIG[who][1]
            for p in parts:
                if not p['alt']: rows(p['rows'], x-45+p['x0'], y-kit.H+p['y0'], x if mirror and mirror[0] else None)
        if q['front']: rows(q['front'])
        im.paste(t, (i % n*(W+4)+2, i//n*(H+4)+2))
    im = im.resize((im.width*z, im.height*z), 0); im.save(out); print(out, im.size)
