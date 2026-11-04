"""Renders all card figures to one PNG sheet for review: one row per suit, 8x scale.

  python3 tools/pixel-art/preview.py [out.png] [first_rank] [last_rank]
"""
import os
import sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sprites as S  # noqa: E402

out = sys.argv[1] if len(sys.argv) > 1 else 'figures.png'
first = int(sys.argv[2]) if len(sys.argv) > 2 else 1
last = int(sys.argv[3]) if len(sys.argv) > 3 else max(S.FIGURES)
ranks = [r for r in sorted(S.FIGURES) if first <= r <= last]
SCALE, PAD = 8, 24
cell = 16 * SCALE + PAD
suits = list(S.SUITS)
img = Image.new('RGB', (cell * len(ranks) + PAD, cell * len(suits) + PAD + 16), '#f3e6c8')
draw = ImageDraw.Draw(img)
for col, rank in enumerate(ranks):
    name, rows = S.FIGURES[rank]
    draw.text((PAD + col * cell, 4), f'{rank} {name}', fill='#1d1622')
    for row, suit in enumerate(suits):
        ox, oy = PAD + col * cell, PAD + 16 + row * cell
        for y, line in enumerate(S.centred(rows)):
            for x, ch in enumerate(line):
                c = S.colour(ch, suit)
                if ch != '.' and c:
                    draw.rectangle([ox + x * SCALE, oy + y * SCALE, ox + (x + 1) * SCALE - 1, oy + (y + 1) * SCALE - 1], fill=c)
img.save(out)
print(out, img.size)
