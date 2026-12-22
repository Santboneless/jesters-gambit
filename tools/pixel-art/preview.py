"""Renders the card figures to one PNG sheet for review: one row per suit, 5x scale.

  python3 tools/pixel-art/preview.py [out.png] [first_rank] [last_rank]
"""
import os
import sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sprites as S  # noqa: E402
import figures32 as F  # noqa: E402
import kit32  # noqa: E402

out = sys.argv[1] if len(sys.argv) > 1 else 'figures.png'
first = int(sys.argv[2]) if len(sys.argv) > 2 else 1
last = int(sys.argv[3]) if len(sys.argv) > 3 else 30
ranks = [r for r in range(first, last + 1) if r in F.FIG]
SCALE, PAD = 5, 20
cell = 32 * SCALE + PAD
img = Image.new('RGB', (cell * len(ranks) + PAD, cell * len(S.SUITS) + PAD + 16), '#f3e6c8')
draw = ImageDraw.Draw(img)
for col, rank in enumerate(ranks):
    name, rows = F.FIG[rank]
    draw.text((PAD + col * cell, 4), f'{rank} {name}', fill='#1d1622')
    for row, suit in enumerate(S.SUITS):
        ox, oy = PAD + col * cell, PAD + 16 + row * cell
        for y, line in enumerate(rows):
            for x, ch in enumerate(line):
                if ch != '.':
                    draw.rectangle([ox + x * SCALE, oy + y * SCALE, ox + (x + 1) * SCALE - 1, oy + (y + 1) * SCALE - 1],
                                   fill=kit32.EXTRA.get(ch) or S.colour(ch, suit))
img.save(out)
print(out, img.size)
