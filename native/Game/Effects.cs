// What is thrown about when a character shows what it can do (the Fx toolbox of fx/cardfx.ts). What every card throws, when
// and where is written down by tools/bake.mjs in effects.bin, in the drawing's own units (0 to 32 across the card, y down);
// here it is thrown. Each effect is there three times, a little different.
using System.IO.Compression;
using System.Text.Json;

namespace JestersGambit.Desktop;
using Engine;

public sealed class Effects {
    /// <summary>One throw: what, when (ms of the show), where, and how.</summary>
    sealed class Throw {
        public int T;
        public string Is = "", Name = "";
        public bool Behind;
        public JsonElement E;
        public float N(string name, float otherwise = 0) => E.TryGetProperty(name, out var v) ? v.GetSingle() : otherwise;
        public (float A, float B) Two(string name, float a, float b) => E.TryGetProperty(name, out var v) ? (v[0].GetSingle(), v[1].GetSingle()) : (a, b);
        public bool Yes(string name, bool otherwise = false) => E.TryGetProperty(name, out var v) ? v.ValueKind == JsonValueKind.True : otherwise;
        public string[] Colours(string name) => E.TryGetProperty(name, out var v) ? [.. v.EnumerateArray().Select(x => x.GetString()!)] : [];
    }
    sealed record Script(int Quake, Throw[][] Runs);
    /// <summary>An effect that is running: its card, since when, and the next throw.</summary>
    sealed class Running { public required Throw[] Throws; public required Card Card; public double Since; public int Next; public float Left, Top, U; public object? Tag; }

    readonly Particles all;
    Task<Dictionary<string, Script>> scripts = Fetch();
    readonly List<Running> running = [];
    public Effects(Particles all) => this.all = all;

    /// <summary>Other characters are on the cards: what those throw. What still flies is the old one's, but nothing new of it comes.</summary>
    public void Dress() { Stop(); scripts = Fetch(); }
    static Task<Dictionary<string, Script>> Fetch() { var theme = Art.Cast.Look; return Task.Run(() => Read(theme == Theme.Old ? "effects.bin" : $"effects-{theme}.bin")); }
    static Dictionary<string, Script> Read(string file) {
        using var z = new ZLibStream(new MemoryStream(Art.Resource(file)), CompressionMode.Decompress);
        var doc = JsonDocument.Parse(z);
        return doc.RootElement.EnumerateObject().ToDictionary(c => c.Name, c => new Script(c.Value.GetProperty("quake").GetInt32(), [.. c.Value.GetProperty("runs").EnumerateArray().Select(r => r.EnumerateArray().Select(e => new Throw {
            T = e.GetProperty("t").GetInt32(), Is = e.GetProperty("is").GetString()!, Name = e.TryGetProperty("name", out var n) ? n.GetString()! : "", Behind = e.TryGetProperty("back", out _), E = e,
        }).ToArray())]));
    }
    /// <summary>How hard the table shakes at the blow: 0 not at all, 1 a little, 2 hard.</summary>
    public int Quake(Card c) => scripts.Result[Art.Key(c)].Quake;

    /// <summary>The show of the card at (cx, cy) with this zoom begins at `since`.</summary>
    public void Play(Card c, float cx, float cy, float z, double since, object? tag = null) {
        var runs = scripts.Result[Art.Key(c)].Runs;
        var show = Art.Of(c).Show;
        float w = 144 * z, h = 210 * z;
        all.Stage(w / 48 * show.Pop);
        running.Add(new() { Throws = runs[Random.Shared.Next(runs.Length)], Card = c, Since = since, Left = cx, Top = cy - h / 2 + h * (16 + 32 * 1.5f) / 70, U = w / 32 * show.Pop, Tag = tag });
        all.Out = Math.Max(all.Out, since + show.Ms);
    }
    public void Stop(object? tag = null) => running.RemoveAll(r => tag is null || r.Tag == tag);
    public void Update(double now) {
        foreach (var r in running) while (r.Next < r.Throws.Length && now >= r.Since + r.Throws[r.Next].T) Do(r, r.Throws[r.Next++]);
        running.RemoveAll(r => r.Next >= r.Throws.Length);
    }

    const float Tau = MathF.Tau;
    static float Rad(float deg) => deg * MathF.PI / 180;
    static readonly Tint purple = new("", "#8a5fd0", "#3a2566", "#cfb3f3", "#efe4ff");
    void Do(Running r, Throw t) {
        // Pixels of the grid to a unit, and where the feet of the character are.
        float u = r.U / all.Cell;
        float X(float x) => r.Left / all.Cell + (x - 16) * u;
        float Y(float y) => r.Top / all.Cell + (y - 32) * u;
        var suit = r.Card.IsNumber ? Art.Of(r.Card.Suit) : purple;
        Color One(string c) => c switch { "@m" => suit.Main, "@d" => suit.Dark, "@l" => suit.Light, "@t" => suit.Pale, _ => c };
        float x = X(t.N("x")), y = Y(t.N("y"));
        Color[] ramp = [.. t.Colours("ramp").Select(One)];
        float Life(float a, float b) { var (p, q) = t.Two("life", a, b); return all.Rnd(p, q); }
        void Each(Action<int> go) { for (int i = 0, n = Math.Max(1, (int)MathF.Floor(t.N("n") + .5f)); i < n; i++) go(i); }
        (float, float) Fly() {
            var (a, b) = t.Two("v", 0, 0);
            float dir = Rad(t.N("dir") + all.Rnd(-.5f, .5f) * t.N("spread", 360)), s = all.Rnd(a, b) * u;
            return (MathF.Cos(dir) * s, MathF.Sin(dir) * s);
        }
        float Off(float otherwise) { float j = t.N("jitter", otherwise) * u; return all.Rnd(-j, j); }
        switch (t.Is) {
            case "puffs": Each(_ => {
                var (r0, r1) = t.Two("r", 1, 2);
                float size = all.Rnd(r0, r1) * u, max = Life(.35f, .7f), px = x + Off(1), py = y + Off(1);
                var (vx, vy) = Fly();
                Particle Puff(float dx, float dy, float k, float last, float slow) => new() { Is = Bit.Puff, Back = t.Behind, X = px + dx, Y = py + dy, Vx = vx * slow, Vy = vy * slow, G = t.N("g") * u, Drag = t.N("drag", 2.6f), R0 = size * .45f * k, R1 = size * k, Ramp = ramp, Max = max * last, Flat = t.N("flat", 1), Outline = t.Yes("outline", true) };
                all.Add(Puff(0, 0, 1, 1, 1));
                // Small ones stick to it, so it reads as a lump of cloud and not as a ball.
                if (t.Yes("solo")) return;
                float a = all.Rnd(0, Tau);
                foreach (var (d, k) in ((float, float)[])[(0, .72f), (2.2f, .62f), (4.1f, .5f)]) all.Add(Puff(MathF.Cos(a + d) * size * .85f, MathF.Sin(a + d) * size * .75f, k, all.Rnd(.75f, 1.05f), all.Rnd(.88f, 1.02f)));
            }); break;
            case "sparks": Each(_ => {
                var (vx, vy) = Fly();
                all.Add(new() { Is = Bit.Spark, Back = t.Behind, X = x + Off(.5f), Y = y + Off(.5f), Vx = vx, Vy = vy, G = t.N("g") * u, Drag = t.N("drag", 1.4f), Size = t.N("len", 5) * u, W = Math.Max(1, MathF.Round(t.N("w", 1) * u)), Ramp = ramp, Max = Life(.25f, .55f), Outline = t.Yes("outline", true) });
            }); break;
            case "throw": {
                Color[] own = [.. t.Colours("colours").Select(One)];
                float spin = t.N("spin", 9);
                Each(i => {
                    var (vx, vy) = Fly();
                    var (main, light) = own.Length > 0 ? (own[i % own.Length], own[(i + 1) % own.Length]) : (suit.Main, suit.Light);
                    all.Add(new() {
                        Is = Bit.Sprite, Back = t.Behind, Im = all.Sprite(t.Name, main, light, suit.Pale), X = x + Off(1), Y = y + Off(1), Vx = vx, Vy = vy, G = t.N("g", 90) * u, Drag = t.N("drag", .9f), Rot = spin == 0 ? 0 : all.Rnd(0, Tau), Vr = spin == 0 ? 0 : all.Rnd(-1, 1) * spin,
                        Max = Life(.7f, 1.2f), Size = t.N("size", 1) * all.Rnd(.85f, 1.25f), Wob = t.N("wob") * u, A0 = all.Rnd(0, Tau),
                    });
                });
                break;
            }
            case "ring": {
                var (a0, a1) = t.Two("arc", 0, 0);
                all.Add(new() { Is = Bit.Ring, Back = !t.Yes("over"), X = x, Y = y, R0 = t.N("from", 2) * u, R1 = t.N("rad") * u, W = t.N("w", 2.4f) * u, Ramp = ramp, Max = Life(.45f, .45f), Flat = t.N("flat", 1), Outline = t.Yes("outline", true), A0 = Rad(a0), A1 = Rad(a1) });
                break;
            }
            case "slash": all.Add(new() { Is = Bit.Slash, Back = t.Behind, X = x, Y = y, R0 = t.N("rad") * u, A0 = Rad(t.N("a0")), A1 = Rad(t.N("a1")), W = t.N("w", 5) * u, Ramp = ramp, Max = Life(.34f, .34f), Flat = t.N("flat", 1) }); break;
            case "bolt": all.Add(new() { Is = Bit.Bolt, Back = t.Behind, X = x, Y = y, Tx = X(t.N("x1")), Ty = Y(t.N("y1")), W = t.N("w", 1.6f) * u, Size = t.N("wild", 7) * u, Ramp = ramp, Max = Life(.32f, .32f), Rot = all.Rnd(0, 99) }); break;
            case "beam": {
                float dir = Rad(t.N("dir")), len = t.N("len") * u;
                all.Add(new() { Is = Bit.Beam, Back = t.Behind, X = x, Y = y, Tx = x + MathF.Cos(dir) * len, Ty = y + MathF.Sin(dir) * len, W = t.N("w", 5) * u, Ramp = ramp, Max = Life(.5f, .5f) });
                break;
            }
            case "glow": all.Add(new() { Is = Bit.Glow, Back = !t.Yes("over"), X = x, Y = y, R0 = t.N("rad") * .6f * u, R1 = t.N("rad") * u, Ramp = ramp, W = t.N("a", .8f), Max = Life(.5f, .5f) }); break;
            case "cracks": {
                float n = t.N("n");
                for (int i = 0; i < n; i++) all.Add(new() { Is = Bit.Crack, Back = true, X = x, Y = y, Rot = i / n * Tau + all.Rnd(-.3f, .3f), Size = t.N("len", 4) * u, W = t.N("w", 1.6f) * u, Ramp = ramp, Flat = .55f, Max = Life(.9f, .9f) });
                break;
            }
            case "shout": all.Add(new() { Is = Bit.Text, Text = t.Name, X = x, Y = y, Vy = -3 * u, Ramp = ramp, Wob = t.N("wob"), Size = Math.Max(1, MathF.Round(u / 1.4f)), Max = 1.25f }); break;
        }
    }
}
