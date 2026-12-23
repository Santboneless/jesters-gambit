"""Renders whole cards (character in its scene) to one PNG sheet for review: one row per suit.

  python3 tools/pixel-art/preview.py [out.png] [rank,rank,... | all] [scale] [theme: medieval | clockwork]
"""
import os, sys
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
THEME = sys.argv[4] if len(sys.argv) > 4 else 'medieval'
import kit  # noqa: E402
if THEME == 'clockwork': import clockwork as F, clockwork_scenes as C  # noqa: E401,E402
else: import characters as F, scenes as C  # noqa: E401,E402

# main, dark, light, tint: as in data.ts and Pixel.tsx
SUITS = {'crimson': ('#c8352a', '#7e1d18', '#ef8a74', '#f4d6cc'), 'azure': ('#2f6fd0', '#1b3f80', '#8fb6ef', '#d6e2f5'), 'verdant': ('#2f8f45', '#1a5428', '#8fd19a', '#d4ead7'),
         'gold': ('#e8b231', '#9a6d12', '#f7dc8c', '#f6e7bd'), 'pearl': ('#a9b3bf', '#5c6672', '#e9eef3', '#eef1f5'), 'onyx': ('#4a4256', '#17131c', '#9a92a6', '#dcd8e0')}
FIG_ROW, HAZE = 16, .2  # as in apps/web/src/art/cardart.ts
rgb = lambda h: tuple(int(h[j:j+2], 16) for j in (1, 3, 5))

def card(k, suit):
    pal = {c: rgb(h) for c, h in {**kit.PAL, **kit.suit_tones(*SUITS[suit])}.items()}; parts = F.FIG[k][1]
    over = pal[kit.SUIT_LETTERS[8]] if isinstance(k, int) else rgb('#2a1a4a'); im = Image.new('RGB', (C.W, C.H)); o = kit.px(0)
    for y in range(C.H):
        for x in range(C.W):
            p = tuple(round(a+(b-a)*HAZE) for a, b in zip(pal[C.SCENE[k][y][x]], over)); fy = y-FIG_ROW+o
            for q in parts:
                if not q.get('alt') and 0 <= fy-q['y0'] < len(q['rows']) and 0 <= x+o-q['x0'] < len(q['rows'][0]) and q['rows'][fy-q['y0']][x+o-q['x0']] != '.': p = pal[q['rows'][fy-q['y0']][x+o-q['x0']]]
            im.putpixel((x, y), p)
    return im

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'cards.png'; want = sys.argv[2] if len(sys.argv) > 2 else 'all'; s = int(sys.argv[3]) if len(sys.argv) > 3 else 3
    keys = [k for k in F.FIG if want == 'all' or str(k) in want.split(',')]; w, h = C.W*s+8, C.H*s+8
    img = Image.new('RGB', (len(keys)*w, len(SUITS)*h), '#2f4a3c')
    for i, k in enumerate(keys):
        for j, suit in enumerate(SUITS): img.paste(card(k, suit).resize((C.W*s, C.H*s), 0), (i*w+4, j*h+4))
    img.save(out); print(out, img.size)
