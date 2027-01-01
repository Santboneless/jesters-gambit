// The story book, drawn (bookart.ts, D-205): its cover in each theme, its pages, the table it lies on, a page that turns, the shelf, and
// the shutters before a place that nobody has seen yet. All in cells: one pixel here is one pixel of the pictures in it. The same
// numbers and colours as in the browser. Sizes: BookPlan.cs in the engine.
namespace JestersGambit.Desktop;
using Engine;

static class BookArt {
    static readonly Color ink = "#1d1622";
    static double Noise(double x, double y) => Scenery.Noise(x, y);
    static readonly int[] bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    /// <summary>Between two steps the dots decide.</summary>
    static Color Step(Color[] ramp, double v, int x, int y) => ramp[Math.Clamp((int)Math.Floor(v + (bayer[(y & 3) * 4 + (x & 3)] + .5) / 16), 0, ramp.Length - 1)];
    static int R(double v) => (int)Math.Floor(v + .5);
    /// <summary>Pixel by pixel; null: nothing there.</summary>
    static Board Pixels(int w, int h, Func<int, int, Color?> of) {
        var b = Board.Of(w, h);
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) if (of(x, y) is { } c) b.Px[y * w + x] = Board.Int(c);
        return b;
    }

    // ---- colours, dark to light -------------------------------------------------------------------------
    static readonly Color[] leather = ["#220d10", "#381617", "#4f211d", "#673026", "#804232", "#9d5b40"], gold = ["#5a3514", "#96601f", "#cf962f", "#f4c542", "#ffe9a0"],
        brass = ["#3a2118", "#5e3014", "#8a551f", "#b87a2b", "#dc9b2a", "#f8d050"], copper = ["#3d1613", "#6a2a20", "#9a4630", "#c86e48", "#efa67a"],
        oldPaper = ["#7d6040", "#a88a5c", "#cdb27f", "#e2ce9f", "#eedfb9", "#f5ead0"], courtPaper = ["#735238", "#9c7850", "#c5a474", "#dcc297", "#ead7b2", "#f3e7cb"],
        oldDesk = ["#0d0a12", "#17101a", "#241721", "#332028", "#432b2d", "#54372f"], courtDesk = ["#0b0d12", "#131820", "#1c242c", "#283238", "#364143", "#46514d"],
        wood = ["#0f0a10", "#1b1118", "#2a1a1f", "#3c2524", "#52332a", "#6d4632", "#8a5d3d"], blind = ["#10141a", "#1b2229", "#28323a", "#36424a", "#495760"], boards = ["#140d12", "#21151a", "#312021", "#432d29", "#583d33"],
        gear = ["#ffe27a", "#c98a2b", "#7a4a1c"], small = ["#efa67a", "#b25a3a", "#5e2a1c"];
    /// <summary>Plates and gears instead of leather and gold.</summary>
    static bool Iron(string look) => look == "clockwork";
    static Color[] Paper(string look) => Iron(look) ? courtPaper : oldPaper;

    // ---- the cover --------------------------------------------------------------------------------------
    /// <summary>A metal corner: `sx`, `sy`: which way it looks.</summary>
    static void Corner(Board g, int x, int y, int sx, int sy, int size, Color[] ramp) {
        void One(int i, int j, Color c) => g.Fill(sx > 0 ? x + i : x - 1 - i, sy > 0 ? y + j : y - 1 - j, 1, 1, c);
        for (int j = 0; j < size; j++) for (int i = 0; i < size - j; i++)
            One(i, j, i == size - j - 1 || (i == 0 && j == size - 1) ? ink : i == 0 || j == 0 ? ramp[^2] : i + j == size - 2 ? ramp[1] : ramp[(i + j) % 5 == 0 ? 3 : 2]);
        for (int k = 2; k < 5; k++) { One(k, 3, ink); One(3, k, ink); }
        One(3, 3, ramp[^1]);
    }
    static void Rivet(Board g, int x, int y) { g.Fill(x - 1, y, 3, 1, brass[0]); g.Fill(x, y - 1, 1, 3, brass[0]); g.Fill(x, y, 1, 1, brass[^1]); g.Fill(x - 1, y - 1, 1, 1, brass[^1]); }
    static void Round(Board g, int x, int y, int r, Color c) { for (int j = -r; j <= r; j++) { int w = R(Math.Sqrt(r * r - j * j + r * .6)); g.Fill(x - w, y + j, 2 * w + 1, 1, c); } }
    /// <summary>Where the little window with the gears is on a cover of the Clockwork Court.</summary>
    static (int X, int Y, int R) Eye(int w, int h) => (R(w / 2.0 + 2), R(h * .45), R(Math.Min(w, h) * .24));

    /// <summary>The closed book from the front. `top`: its back is above, not on the left.</summary>
    public static Board Cover(string look, int w, int h, bool top = false) {
        int back = Math.Max(6, R((top ? h : w) * .07));
        bool iron = Iron(look);
        var g = Pixels(w, h, (x, y) => {
            int corner = Math.Min(x, w - 1 - x) + Math.Min(y, h - 1 - y);
            if (corner < 2) return null;
            if (x == 0 || y == 0 || x == w - 1 || y == h - 1 || corner == 2) return ink;
            var (s, along) = top ? (y, x) : (x, y);
            if (s == back) return ink;
            if (s < back) {
                double round = 1 + 3 * Math.Sin(Math.PI * (s + .5) / back);
                bool band = Math.Abs(((along - 9) % 24 + 24) % 24 - 12) < 2;
                return Step(iron ? copper : leather, round + (band ? 1 : 0) - .3, x, y);
            }
            int edge = Math.Min(Math.Min(x - (top ? 0 : back), w - x), Math.Min(y - (top ? back : 0), h - y));
            if (iron) {
                // Four plates, lit from above; each of them a little different.
                int mx = R((w + (top ? 0 : back)) / 2.0), my = R((h + (top ? back : 0)) / 2.0);
                if (x == mx || y == my) return brass[0];
                if (x == mx + 1 || y == my + 1) return brass[4];
                int plate = (x > mx ? 1 : 0) + (y > my ? 2 : 0);
                return Step(brass, 2.1 + .35 * Noise(plate, 4) + (edge < 3 ? 1.1 : 0) - .8 * (y % my / (double)my) + (Noise(x / 7, y) > .86 ? .6 : 0), x, y);
            }
            // Leather: dark in the middle, rubbed light where hands were.
            double worn = Math.Max(0, 1 - edge / 9.0) * 1.7 + (Noise(x / 3, y / 2) - .5) * .9;
            double creased = Noise(Math.Floor((x + y * .7) / 2), Math.Floor((x - y) / 9.0)) > .93 ? -.9 : 0;
            return Step(leather, 1.75 + worn + creased, x, y);
        });
        var (l, t) = top ? (0, back) : (back, 0);
        if (iron) {
            foreach (int px in (int[])[l + 5, w - 6]) foreach (int py in (int[])[t + 5, h - 6]) Rivet(g, px, py);
            for (int k = 1; k < 4; k++) { int x = R(l + (w - l) * k / 4.0) + (k == 2 ? 4 : 0); Rivet(g, x, t + 5); Rivet(g, x, h - 6); }
            var o = Eye(w, h);
            foreach (var (r, col) in ((int, Color)[])[(o.R + 4, ink), (o.R + 3, brass[5]), (o.R + 2, brass[3]), (o.R + 1, brass[1]), (o.R, "#120d14")]) Round(g, o.X, o.Y, r, col);
            for (int k = 0; k < 8; k++) { var (s, c) = Math.SinCos(k / 8.0 * Math.PI * 2 + .39); g.Fill(R(o.X + c * (o.R + 2)), R(o.Y + s * (o.R + 2)), 1, 1, brass[0]); }
        } else {
            // A line of gold all round, and a dotted one beside it.
            foreach (var (d, col, gap) in ((int, Color, int)[])[(5, gold[2], 0), (7, gold[1], 3)]) {
                int x0 = l + d, y0 = t + d, x1 = w - 1 - d, y1 = h - 1 - d;
                Color Old(double a, double b) => Noise(a, b) > .88 ? gold[0] : col;
                for (int x = x0; x <= x1; x++) if (gap == 0 || x % gap > 0) { g.Fill(x, y0, 1, 1, Old(x, 1)); g.Fill(x, y1, 1, 1, Old(x, 2)); }
                for (int y = y0; y <= y1; y++) if (gap == 0 || y % gap > 0) { g.Fill(x0, y, 1, 1, Old(3, y)); g.Fill(x1, y, 1, 1, Old(4, y)); }
            }
            var e = Art.Emblem;
            int cx = R((w + l) / 2.0), cy = R((h + t) / 2.0 - 1), r = R(e.W / 2.0) + 4;
            if (w - l > 2 * r + 18 && h - t > 2 * r + 14) foreach (var (q, col) in ((int, Color)[])[(r + 2, ink), (r + 1, gold[3]), (r, gold[1]), (r - 1, leather[0])]) Round(g, cx, cy, q, col);
            for (int j = 0; j < e.H; j++) for (int i = 0; i < e.W; i++) if (e.Px[j * e.W + i] != 0) g.Fill(cx - e.W / 2 + i, cy - e.H / 2 + j, 1, 1, Scenery.At(e.Px[j * e.W + i]));
        }
        var metal = iron ? copper : gold;
        int size = Math.Max(9, R(Math.Min(w, h) * .11));
        if (top) { Corner(g, 1, h - 1, 1, -1, size, metal); Corner(g, 1, t + 1, 1, 1, size - 3, metal); Corner(g, w - 1, t + 1, -1, 1, size - 3, metal); }
        else { Corner(g, l + 1, 1, 1, 1, size - 3, metal); Corner(g, l + 1, h - 1, 1, -1, size - 3, metal); Corner(g, w - 1, 1, -1, 1, size, metal); }
        Corner(g, w - 1, h - 1, -1, -1, size, metal);
        // The clasp: a strap with a buckle, or a latch.
        int kw = Math.Max(12, R((top ? h : w) * .13)), kh = 11;
        var (kx, ky) = top ? (R(w / 2.0) - 5, h - kw) : (w - kw, R(h / 2.0) - 5);
        void Clasp(int a, int b, int cw, int ch, Color col) { if (top) g.Fill(kx + b, ky + a, ch, cw, col); else g.Fill(kx + a, ky + b, cw, ch, col); }
        Clasp(-1, 0, kw, kh, ink);
        Clasp(0, 1, kw - 1, kh - 2, iron ? copper[2] : leather[4]);
        Clasp(0, 1, kw - 1, 1, iron ? copper[4] : leather[5]);
        Clasp(0, kh - 2, kw - 1, 1, iron ? copper[1] : leather[1]);
        Clasp(2, -1, 7, kh + 2, ink);
        Clasp(3, 0, 5, kh, metal[3]);
        Clasp(3, 0, 1, kh, metal[4]);
        Clasp(7, 1, 1, kh - 1, metal[1]);
        Clasp(5, 4, 1, 3, ink);
        return g;
    }
    /// <summary>What turns behind the little window, on a cover `w` x `h` cells large that is `fine` pixels to a cell; `t` in seconds, in steps, like a clock.</summary>
    static void Gears(Board g, int w, int h, float t, int fine) {
        var o = Eye(w, h);
        float turn = MathF.Floor(t * 6) / 24, r = o.R * fine, x = (o.X + .5f) * fine, y = (o.Y + .5f) * fine;
        var on = Board.Of(g.W, g.H);
        Works.Cog(on, o.X * fine - r * .28f, o.Y * fine + r * .22f, r * .74f, turn, 12, gear, 2, fine);
        Works.Cog(on, o.X * fine + r * .66f, o.Y * fine - r * .5f, r * .46f, -turn * 1.6f + .2f, 8, small, 0, fine);
        for (int j = Math.Max(0, (int)(y - r)); j < Math.Min(g.H, y + r + 1); j++) for (int i = Math.Max(0, (int)(x - r)); i < Math.Min(g.W, x + r + 1); i++)
            if ((i + .5f - x) * (i + .5f - x) + (j + .5f - y) * (j + .5f - y) <= r * r && on.Px[j * g.W + i] is var v and not 0) g.Px[j * g.W + i] = v;
    }
    /// <summary>A cover with its gears, if it has any, `fine` pixels to a cell.</summary>
    public static Board Closed(string look, Board cover, float t, int fine) {
        var g = Board.Of(cover.W * fine, cover.H * fine);
        for (int y = 0; y < g.H; y++) for (int x = 0; x < g.W; x++) g.Px[y * g.W + x] = cover.Px[y / fine * cover.W + x / fine];
        if (Iron(look)) Gears(g, cover.W, cover.H, t, fine);
        return g;
    }
    public static bool Ticks(string look) => Iron(look);

    // ---- the table under it -----------------------------------------------------------------------------
    public static Board Desk(string look, int w, int h) {
        var ramp = Iron(look) ? courtDesk : oldDesk;
        double far = Math.Sqrt(w * w / 4.0 + h * h / 4.0);
        return Pixels(w, h, (x, y) => {
            double dx = x - w / 2.0, dy = (y - h / 2.0) * 1.15, light = 4.4 * (1 - Math.Sqrt(dx * dx + dy * dy) / far);
            if (Iron(look)) {
                int u = x % 48, q = y % 36;
                if (u == 0 || q == 0) return Step(ramp, light - 1.2, x, y);
                if (u is 5 or 43 && q is 5 or 31) return Step(ramp, light + 1.4, x, y);
                return Step(ramp, light + (u == 1 || q == 1 ? .7 : 0) + (Noise(x / 48, y / 36) - .5) * .7, x, y);
            }
            int plank = y / 21, v = y % 21, end = (int)Math.Floor(Noise(plank, 5) * w);
            if (v == 0 || x == end) return Step(ramp, light - 1.5, x, y);
            double grain = Noise(Math.Floor((x + Noise(plank, 2) * 90) / 17), y) > .7 ? -.6 : 0;
            return Step(ramp, light + (v == 1 ? .6 : 0) + grain + (Noise(plank, 1) - .5) * .8, x, y);
        });
    }

    // ---- the pages --------------------------------------------------------------------------------------
    /// <summary>The open book with empty pages, on a sheet as large as its cover.</summary>
    public static Board Open(string look, BookLayout l) {
        var c = l.Cover;
        bool iron = Iron(look);
        int lw = l.Left.W, lh = l.Left.H, edge = BookPlan.Edge;
        var paper = Paper(look);
        var g = Pixels(c.W, c.H, (x, y) => {
            int corner = Math.Min(x, c.W - 1 - x) + Math.Min(y, c.H - 1 - y);
            if (corner < 2) return null;
            int e = Math.Min(Math.Min(x, c.W - 1 - x), Math.Min(y, c.H - 1 - y));
            if (e == 0 || corner == 2) return ink;
            if (e < edge - 1) return iron ? Step(brass, 1.6 + (e == 1 ? 2.2 : 0) + (Noise(x / 5, y / 5) - .5), x, y) : Step(leather, 1.6 + (e == 1 ? 1.4 : 0) + (Noise(x >> 1, y >> 1) - .5), x, y);
            if (e == edge - 1) return ink;
            int px = x - edge, py = y - edge;
            // How far from the fold, and from the outer edge of its page.
            int s = l.Tall ? py < lh ? lh - 1 - py : py - lh : px < lw ? lw - 1 - px : px - lw, out_ = l.Tall ? py < lh ? py : l.Right.H - 1 - (py - lh) : px < lw ? px : 2 * lw - 1 - px;
            int side = l.Tall ? Math.Min(px, lw - 1 - px) : Math.Min(py, lh - 1 - py);
            if (s == 0) return paper[0];
            // The other pages below, seen from their edge.
            if (out_ < 4) return out_ % 2 != 0 ? paper[1] : paper[3];
            if (side == 0) return paper[2];
            double fold = s < 14 ? 2.6 * Math.Pow(1 - s / 14.0, 1.6) : 0, rim = Math.Max(0, 1 - side / 5.0) * .5 + Math.Max(0, 1 - (out_ - 4) / 6.0) * .6;
            return Step(paper, 4.35 - fold - rim + (Noise(x, y) > .985 ? -1 : 0) + (Noise(x / 9, y / 7) - .5) * .35, x, y);
        });
        var metal = iron ? copper : gold;
        Corner(g, 1, 1, 1, 1, 9, metal); Corner(g, c.W - 1, 1, -1, 1, 9, metal); Corner(g, 1, c.H - 1, 1, -1, 9, metal); Corner(g, c.W - 1, c.H - 1, -1, -1, 9, metal);
        if (iron) for (int x = 24; x < c.W - 14; x += 20) { Rivet(g, x, 2); Rivet(g, x, c.H - 3); }
        // A frame for the picture, and a flourish below it if there is room (in the Clockwork Court a gear turns in it).
        int fx = l.Pic.X - c.X, fy = l.Pic.Y - c.Y;
        g.Fill(fx - 3, fy - 3, l.Pic.W + 6, l.Pic.H + 6, paper[1]);
        g.Fill(fx - 2, fy - 2, l.Pic.W + 4, l.Pic.H + 4, paper[4]);
        g.Fill(fx - 1, fy - 1, l.Pic.W + 2, l.Pic.H + 2, ink);
        if (Flourish(l) is not { } spot) return g;
        int mx = spot.X - c.X, my = spot.Y - c.Y;
        foreach (int s in (int[])[-1, 1]) for (int i = 5; i < 30; i++) if ((i < 24 || i % 2 != 0) && (!iron || i > 7)) g.Fill(mx + s * i, my + (i is > 9 and < 15 ? -1 : 0), 1, 1, paper[1]);
        if (!iron) for (int i = 0; i < 4; i++) { g.Fill(mx - 3 + i, my - i, 7 - 2 * i, 1, "#9b3a2c"); g.Fill(mx - 3 + i, my + i, 7 - 2 * i, 1, "#9b3a2c"); }
        return g;
    }
    /// <summary>The middle of the flourish under the picture, on the whole stage.</summary>
    static (int X, int Y)? Flourish(BookLayout l) {
        int from = l.Pic.B + 3, room = l.Left.B - from;
        return room >= 12 ? (l.Pic.X + l.Pic.W / 2, from + room / 2 - 1) : null;
    }
    /// <summary>The gear in it: which cells it covers, and in which of its 4 x 32 positions it is after `t` seconds.</summary>
    public static Cells? Gear(string look, BookLayout l) => Iron(look) && Flourish(l) is { } at ? new(at.X - 8, at.Y - 8, 17, 17) : null;
    public static int Turned(double t) => (int)(t * 4) % 201;
    public static Board Gear(int at) { var g = Board.Of(17 * 4, 17 * 4); Works.Cog(g, 34, 34, 5.4f * 4, at / 32f, 8, gear, 0, 4); return g; }

    /// <summary>Writing that can't be read, on a page that is turning. x, y: where the words begin on this sheet, a unit to a cell.</summary>
    public static void Scribble(Draw d, string look, string text, float x, float y, int w, int h) {
        const int line = 6;
        var tone = Paper(look)[0];
        int at = 0, row = 12;
        foreach (var word in text.Split(' ', StringSplitOptions.RemoveEmptyEntries)) {
            int wide = Math.Max(2, R(word.Length * 2.1));
            if (at + wide > w) { at = 0; row += line; }
            if (row > h - 6) break;
            d.Fill(x + at, y + row, wide, 2, tone);
            at += wide + 3;
        }
        d.Fill(x, y + 1, R(w * .45), 4, tone);
    }
    /// <summary>
    /// A leaf on its way over the fold, `k` from 0 (lies right, or below) to 1 (lies left, or above). `front`: its side that is seen first,
    /// `back`: the other one. In cells, `cell` units each: where the fold is, where the leaf begins along it, how far it reaches, how long it is. It grows towards you in the middle of its way.
    /// </summary>
    public static void Leaf(Draw d, float cell, float k, Picture front, Picture back, int fold, int start, int size, int len, bool tall) {
        var (lift, c) = MathF.SinCos(MathF.PI * k);
        bool first = c >= 0;
        var src = first ? front : back;
        int n = R(Math.Abs(c) * size), dark = R(n + 9 * lift), fineX = src.W / (tall ? len : size), fineY = src.H / (tall ? size : len);
        void Fill(float x, float y, float w, float h, Color tone) => d.Fill(x * cell, y * cell, w * cell, h * cell, tone);
        // Its shadow on the page below.
        int from = first ? fold : fold - dark;
        if (tall) Fill(start, from, len, dark, new Color(20, 10, 14).At(.2 * lift)); else Fill(from, start, dark, len, new Color(20, 10, 14).At(.2 * lift));
        for (int i = 0; i < n; i++) {
            float u = (i + .5f) / n;
            int at = Math.Min(size - 1, (int)(u * size)), s = first ? at : size - 1 - at, x = first ? fold + i : fold - 1 - i, grow = R(lift * (9 * u + 4 * MathF.Sin(MathF.PI * u)));
            float shade = R(lift * (first ? .42f * (1 - u * .4f) : .2f + .2f * u) * 12) / 12f;
            var to = tall ? new Box((start - grow) * cell, x * cell, (len + 2 * grow) * cell, cell) : new Box(x * cell, (start - grow) * cell, cell, (len + 2 * grow) * cell);
            d.Piece(src, tall ? new Rect(0, s * fineY, src.W, fineY) : new Rect(s * fineX, 0, fineX, src.H), to);
            if (shade > 0) d.Fill(to, new Color(24, 12, 18).At(shade));
        }
    }

    // ---- the shelf and the shutters ---------------------------------------------------------------------
    /// <summary>The wall behind the shelf, and its board at row `board`.</summary>
    public static Board Shelf(int w, int h, int board) {
        double far = Math.Sqrt(w * w / 4.0 + h * h / 4.0);
        return Pixels(w, h, (x, y) => {
            double dx = x - w / 2.0, dy = y - board * .72, light = 1 - Math.Sqrt(dx * dx + dy * dy) / far;
            if (y >= board && y < board + 9) return y == board ? wood[6] : y == board + 8 ? ink : Step(wood, 3.2 + 1.6 * light + (Noise(x / 23, y) > .7 ? -.7 : 0), x, y);
            if (y >= board + 9 && y < board + 14) return Step(wood, .6 * light, x, y);
            int u = x % 27;
            return Step(wood, 3.1 * light + (u == 0 ? -1.3 : u == 1 ? .5 : 0) + (Noise(x / 27 * 7 + (u >> 2), y / 19) > .8 ? -.5 : 0), x, y);
        });
    }
    public static Board Shutter(string look, int w, int h) {
        bool iron = Iron(look);
        var ramp = iron ? blind : boards;
        int mid = w / 2;
        var g = Pixels(w, h, (x, y) => {
            if (iron) { // one that rolls down
                int v = y % 6;
                return x < 2 || x >= w - 2 ? ramp[1] : Step(ramp, v == 0 ? 0 : v == 1 ? 3.4 : 2.3 - v * .22 + (Noise(x >> 2, y / 6) - .5) * .4, x, y);
            }
            if (x == mid || x == mid - 1) return ramp[0];
            int u = (x < mid ? x : w - 1 - x) % 11;
            if (y is 7 or 8 or 9 || (y >= h - 10 && y <= h - 8)) return y == 7 || y == h - 10 ? ramp[4] : ramp[3];
            return u == 10 ? ramp[0] : Step(ramp, 1.9 + (u == 0 ? .7 : 0) + (Noise(x / 11 * 3 + u, y / 13) - .5) * .9, x, y);
        });
        if (iron) { g.Fill(mid - 5, h - 8, 11, 4, ink); g.Fill(mid - 4, h - 7, 9, 2, ramp[4]); }
        else foreach (int x in (int[])[mid - 6, mid + 4]) { g.Fill(x - 1, h / 2 - 2, 4, 5, ink); g.Fill(x, h / 2 - 1, 2, 3, "#7d6a4a"); }
        return g;
    }
}
