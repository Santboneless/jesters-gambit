"""The program's icon (D-097): the Jester in front of the moon of the title page, on a grid of 64 x 64 pixels.

    python3 desktop/build/make_icon.py      (needs Pillow)

jester.png is his figure from the card, painted by drawShow() of apps/web/src/art/LivingCard.tsx at t = 0.
Writes icon.png (1024) and icon.ico (16 to 256).
"""
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).parent
N = 64
INK, GOLD, GOLD_DARK = (29, 22, 34, 255), (244, 197, 66, 255), (176, 116, 32, 255)

figure = Image.open(HERE / 'jester.png').convert('RGBA')
figure = figure.resize((figure.width // 2, figure.height // 2), Image.NEAREST)  # he is painted on a grid twice as fine
figure = figure.crop(figure.getbbox())

art = Image.new('RGBA', (N, N))
d = ImageDraw.Draw(art)


def plate(inset, colour, cut):
    """A square with its corners cut off in steps, as everywhere in the game."""
    a, b = inset, N - 1 - inset
    for y in range(a, b + 1):
        k = max(0, cut - min(y - a, b - y))
        d.line([(a + k, y), (b - k, y)], fill=colour)


plate(0, INK, 5)
plate(1, GOLD, 4)
plate(3, GOLD_DARK, 3)
plate(4, INK, 3)
sky = [(20, 16, 48), (29, 23, 67), (42, 32, 88), (61, 43, 105), (88, 58, 116)]
for y in range(5, N - 5):
    k = max(0, 2 - min(y - 5, N - 6 - y))
    d.line([(5 + k, y), (N - 6 - k, y)], fill=sky[min(4, (y - 5) * 5 // (N - 10))] + (255,))
for y in range(-21, 22):
    half = int((21 * 21 - y * y) ** 0.5)
    d.line([(32 - half, 29 + y), (32 + half, 29 + y)], fill=(243, 227, 184, 255) if y < 6 else (220, 199, 156, 255))
for x, y in ((9, 10), (54, 13), (12, 24), (51, 7), (56, 30)):
    d.point((x, y), fill=(255, 246, 218, 255))

w, h = figure.size
x, y = (N - w) // 2, N - 5 - h
inside = art.copy()
art.alpha_composite(figure, (x, max(0, y)))
# He stays inside the frame below and at the sides, but his cap may stick out above it.
mask = Image.new('L', (N, N), 0)
ImageDraw.Draw(mask).rectangle([5, 0, N - 6, N - 6], fill=255)
art = Image.composite(art, inside, mask)

art.resize((1024, 1024), Image.NEAREST).save(HERE / 'icon.png')
sizes = [(s, s) for s in (16, 24, 32, 48, 64, 128, 256)]
big = art.resize((256, 256), Image.NEAREST)
small = {s: (art.resize(s, Image.NEAREST) if s[0] % N == 0 else art.resize((N * 4, N * 4), Image.NEAREST).resize(s, Image.LANCZOS)) for s in sizes}
big.save(HERE / 'icon.ico', sizes=sizes, append_images=[small[s] for s in sizes if s != (256, 256)])
print('icon.png, icon.ico')
