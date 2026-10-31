"""Procedural pixel scenery: castle towers, parchment, score shields, pixel digits."""
import random

STONE = {'1': '#9a97a8', '2': '#7d7a8e', '3': '#625f74', 'm': '#3a3848', 'K': '#1d1622',
         'g': '#f4c542', 'o': '#f39a2b', 'd': '#2b2235', 'w': '#5a3820', 'p': '#8a8794'}


def rows_to_svg(grid, palette, scale=1, label=None, extra_style=''):
    """grid: list of strings; palette: char -> colour. Returns crisp inline SVG."""
    h, w = len(grid), max(len(r) for r in grid)
    groups = {}
    for y, r in enumerate(grid):
        x = 0
        while x < len(r):
            c = r[x]
            if c == '.' or c == ' ':
                x += 1
                continue
            run = 1
            while x + run < len(r) and r[x + run] == c:
                run += 1
            groups.setdefault(c, []).append(f"M{x} {y}h{run}v1h-{run}z")
            x += run
    paths = ''.join(f'<path fill="{palette[c]}" d="{"".join(d)}"></path>' for c, d in groups.items())
    aria = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    return (f'<svg viewBox="0 0 {w} {h}" width="{w * scale}" height="{h * scale}" shape-rendering="crispEdges" {aria} '
            f'style="display: block{extra_style}">{paths}</svg>')


def tower(seed, flag_main, flag_dark, mirror=False, height=150, width=32):
    """A castle tower with a flag, battlements, brick pattern, glowing arrow slits and a door."""
    rnd = random.Random(seed)
    g = [['.'] * width for _ in range(height)]

    def put(x, y, c):
        if 0 <= x < width and 0 <= y < height:
            g[y][x] = c

    cx = width // 2
    # flag pole + flag
    for y in range(0, 20):
        put(cx, y, 'K')
    put(cx, 0, 'g')
    for y in range(1, 8):
        for x in range(cx + 1, cx + 1 + (9 - abs(4 - y))):
            put(x, y, 'F' if (x + y) % 5 else 'f')
    for y in range(1, 8):  # flag outline
        put(cx + 1 + (9 - abs(4 - y)), y, 'K')
    # crown (wider top) rows 20..34
    top, crown_bot, body_l, body_r = 20, 34, 3, width - 4
    for y in range(top, crown_bot):
        for x in range(0, width):
            put(x, y, 'm')
    # merlons
    for x in range(0, width):
        merlon = (x // 4) % 2 == 0
        for y in range(top, top + 5):
            put(x, y, 'mortar' if False else ('.' if not merlon else 'm'))
    # bricks for crown and body
    def brick_band(x0, x1, y0, y1):
        for y in range(y0, y1):
            row = (y - y0) // 3
            for x in range(x0, x1):
                if (y - y0) % 3 == 2:
                    g[y][x] = 'm'
                    continue
                offset = 3 if row % 2 else 0
                if (x - x0 + offset) % 6 == 5:
                    g[y][x] = 'm'
                    continue
                brick_id = (row, (x - x0 + offset) // 6)
                rr = random.Random(hash((seed, brick_id)))
                g[y][x] = rr.choice('1222233')
    for x in range(0, width):
        if (x // 4) % 2 == 0:
            brick_band(x, x + 1, top, top + 5)
    brick_band(0, width, top + 5, crown_bot)
    # corbel shadow under crown
    for x in range(0, width):
        put(x, crown_bot, 'K' if x in (0, width - 1) or x % 3 == 0 else 'd')
    # body
    brick_band(body_l, body_r, crown_bot + 1, height)
    for y in range(crown_bot + 1, height):
        put(body_l - 1, y, 'K')
        put(body_r, y, 'K')
    # outline of merlons/crown
    for y in range(top, crown_bot):
        put(0, y, 'K') if (0 // 4) % 2 == 0 else None
        put(width - 1, y, 'K')
    for x in range(width):
        if (x // 4) % 2 == 0:
            put(x, top - 1 + 0, g[top][x])
            if x == 0 or ((x - 1) // 4) % 2 == 1:
                for y in range(top, top + 5):
                    put(x, y, 'K')
            if x == width - 1 or ((x + 1) // 4) % 2 == 1:
                for y in range(top, top + 5):
                    put(x, y, 'K')
            put(x, top, 'K')
        else:
            put(x, top + 5, 'K')
    # arrow-slit windows with warm glow
    for wy in (46, 74, 102):
        for y in range(wy, wy + 9):
            for x in range(cx - 1, cx + 1):
                put(x, y, 'o' if y > wy + 2 else 'g')
            put(cx - 2, y, 'K')
            put(cx + 1, y, 'K')
        put(cx - 1, wy - 1, 'K'); put(cx, wy - 1, 'K')
        put(cx - 1, wy + 9, 'K'); put(cx, wy + 9, 'K')
    # door (arched) at the bottom
    dy0 = height - 22
    for y in range(dy0, height):
        half = 5 if y > dy0 + 3 else [2, 3, 4, 5][y - dy0]
        for x in range(cx - half, cx + half):
            put(x, y, 'w' if (x - cx) % 3 else 'K')
        put(cx - half - 1, y, 'K')
        put(cx + half, y, 'K')
    put(cx + 2, height - 10, 'g')  # door ring
    grid = [''.join(r) for r in g]
    if mirror:
        grid = [r[::-1] for r in grid]
    pal = dict(STONE)
    pal['F'] = flag_main
    pal['f'] = flag_dark
    return grid, pal


def parchment(w, h, seed=7):
    """Pixel parchment with a ragged, darker edge and a few speckles."""
    rnd = random.Random(seed)
    g = [['.'] * w for _ in range(h)]
    # ragged edge profile
    left = [rnd.choice([0, 0, 1, 1, 2]) for _ in range(h)]
    right = [rnd.choice([0, 0, 1, 1, 2]) for _ in range(h)]
    top = [rnd.choice([0, 0, 1, 1, 2]) for _ in range(w)]
    bot = [rnd.choice([0, 0, 1, 1, 2]) for _ in range(w)]
    for y in range(h):
        for x in range(w):
            if x < left[y] or x >= w - right[y] or y < top[x] or y >= h - bot[x]:
                continue
            edge = min(x - left[y], w - 1 - right[y] - x, y - top[x], h - 1 - bot[x] - y)
            if edge == 0:
                c = 'E'
            elif edge <= 2:
                c = 'e'
            else:
                c = 'P'
                r = rnd.random()
                if r < 0.025:
                    c = 'p'
                elif r < 0.035:
                    c = 'q'
            g[y][x] = c
    pal = {'E': '#5a3c22', 'e': '#c9a96e', 'P': '#ecdcb3', 'p': '#e0cc9c', 'q': '#d6bf8a'}
    return [''.join(r) for r in g], pal


DIGITS = {
    '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'],
    '2': ['111', '001', '111', '100', '111'], '3': ['111', '001', '111', '001', '111'],
    '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
    '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'],
    '8': ['111', '101', '111', '101', '111'], '9': ['111', '101', '111', '001', '111'],
    '-': ['000', '000', '111', '000', '000'],
}


def shield(score, w=20, h=22, rim='Y'):
    """Score shield like the card-back emblem: gold rim, navy field, pixel digits."""
    g = [['.'] * w for _ in range(h)]
    for y in range(h):
        indent = 0 if y <= 12 else (y - 12)
        x0, x1 = indent, w - 1 - indent
        if x0 > x1:
            continue
        for x in range(x0, x1 + 1):
            d = min(x - x0, x1 - x, y, (h - 1 - y) if y > 12 else 99)
            if x in (x0, x1) or y == 0 or y == h - 1 - 0 and x0 == x1:
                c = 'K'
            elif d <= 1 or y <= 1:
                c = rim if x - x0 > 1 or y <= 1 else rim
                if x == x1 - 1 or (y > 12 and x == x1 - 1):
                    c = 'y'
            else:
                c = 'N'
            g[y][x] = c
        if y > 12:
            g[y][x0] = 'K'
            g[y][x1] = 'K'
    # last row point
    g[h - 1] = ['.'] * w
    mid = w // 2
    g[h - 1][mid - 1] = 'K'
    g[h - 1][mid] = 'K'
    g[0] = ['K'] * w
    # digits
    text = str(score)
    neg = text.startswith('-')
    cw = 4 * len(text) - 1
    ox = (w - cw) // 2
    oy = 7
    for i, ch in enumerate(text):
        for dy, row in enumerate(DIGITS[ch]):
            for dx, bit in enumerate(row):
                if bit == '1':
                    g[oy + dy][ox + i * 4 + dx] = 'R' if neg else 'W'
    pal = {'K': '#1d1622', 'Y': '#f4c542', 'y': '#b8862b', 'N': '#23304a', 'W': '#f3e6c8', 'R': '#ff9a85',
           'S': '#9aa3b5', 's': '#5d6578'}
    if rim == 'S':
        pal['Y'] = pal['S']
    return [''.join(r) for r in g], pal


def stars(w, h, n, seed=3):
    rnd = random.Random(seed)
    g = [['.'] * w for _ in range(h)]
    for _ in range(n):
        x, y = rnd.randrange(w), rnd.randrange(h)
        g[y][x] = rnd.choice('aab')
    return [''.join(r) for r in g], {'a': '#5b6290', 'b': '#c9cff0'}
