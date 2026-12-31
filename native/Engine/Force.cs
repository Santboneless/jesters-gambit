// How hard a blow is (apps/web/src/force.ts, D-209), and when everything of it happens and is heard (roadsum.ts): one measure for
// all that is seen, heard and felt of it. It grows with the order of magnitude of the damage and has no end. The browser version
// writes down what comes out of it for many blows (native/tools/blow.mjs), and Tests/BlowTests.cs has to get the same.
namespace JestersGambit.Engine;

/// <summary>A part of a blow that changes the number. `What`: "slip", "worm" or "fury" have sounds of their own.</summary>
public readonly record struct Counted(double Hit, double Times, string? What = null);
/// <summary>What a blow is made of, as far as its time and its sounds need it.</summary>
public sealed record Making(double From, IReadOnlyList<Counted> Parts, double Total, double Share = 0, bool Last = false);
/// <summary>When each part counts and how long the number runs then, when it draws back, when both blows set off, when they land, how long the world stands still then, and when the results come (ms).</summary>
public sealed record Plan(double[] At, double[] Rolls, double Draws, double Goes, double Lands, double Stop, double Ends);
/// <summary>One sound: `After` so many ms; `Tier`: a size, or an octave.</summary>
public readonly record struct Heard(string Name, double Volume, double Pitch, int Tier, double After);
/// <summary>How far something shakes at most, for how long, and how far it turns (degrees; only the browser can).</summary>
public readonly record struct Shaking(double Far, double Ms, double Turn);
/// <summary>What bursts out of him when it lands.</summary>
public readonly record struct Burst(double Ring, double Width, int Rings, int Sparks, double Speed, int Chips, int Cracks, int Coins, int Stars);

public static class Force {
    static double Log(double n) => Math.Log10(Math.Max(1, n));
    static int Whole(double x) => (int)Math.Floor(x + .5);
    /// <summary>The size of a number: 0.7 for 50, 1.7 for 500, 5 for a million, 8 for a billion.</summary>
    public static double Size(double n) => Math.Max(0, Log(n) - 1);
    /// <summary>The same in whole steps.</summary>
    public static int Tier(double n) { int tier = 0; for (double least = 100; n >= least; least *= 10) tier++; return tier; }
    /// <summary>What the number looks like: 0 to 4, 5 from a million on, 6 from a billion, 7 from a trillion.</summary>
    public static int Heat(double n) => Tier(n) is var t && t < 5 ? t : t < 8 ? 5 : t < 11 ? 6 : 7;
    /// <summary>How hard it lands: its size, and up to a step more for the part of his life that it takes.</summary>
    public static double Of(double hit, double share = 0) => hit > 0 ? Size(hit) + 1.2 * Math.Min(1, share) : 0;
    /// <summary>And his on you: only the part of your life counts.</summary>
    public static double Pain(double share) => 4 * Math.Min(1, share);
    /// <summary>From 0 towards 1: half of the way at `half`, and half of the rest with every `half` more.</summary>
    public static double Towards(double force, double half) => 1 - Math.Pow(2, -force / half);

    public static double Stop(double force) => 190 * Towards(force, 3.5);
    public static double Breath(double force) => 480 * Math.Max(0, Towards(force, 4) - .42);
    static double Calm(double force, bool last) => 420 * Math.Max(0, Towards(force, 4) - .36) + (last ? 330 * Math.Max(0, Towards(force, 4) - .3) : 0);
    static double Roll(double from, double to) => 140 + 130 * Math.Min(1.6, Math.Abs(Log(to) - Log(from)));

    public static Shaking Shake(double force) => new(44 * Towards(force, 4), 260 + 640 * Towards(force, 4), 1.2 * Math.Max(0, Towards(force, 5) - .2));
    public static Shaking Kick(double force) => new(2 + 13 * Towards(force, 4.5), 200, 0);
    /// <summary>Where the table is `t` ms after it was hit; `Room`: 1 to 0, how much of the shaking is left.</summary>
    public static (double X, double Y, double Turn, double Room) Tremor(Shaking s, double t) {
        if (t < 0 || t >= s.Ms) return default;
        double room = (1 - t / s.Ms) * (1 - t / s.Ms);
        double Wave(double hertz, double from) => Math.Sin(t / 1000 * hertz * 2 * Math.PI + from);
        return (s.Far * .8 * room * (.65 * Wave(8.3, .7) + .35 * Wave(19, 0)), -s.Far * room * (.7 * Wave(10.5, Math.PI / 2) + .3 * Wave(23, Math.PI / 2)), s.Turn * room * Wave(7.1, .4), room);
    }
    public static Burst Bursts(double force) {
        double soon = Towards(force, 3), late = Towards(force, 6);
        int From(double least, double most) => force < least ? 0 : Whole(most * Towards(force - least + .6, 3));
        return new(45 + 640 * late, 7 + 30 * late, 1 + (force >= 3 ? 1 : 0) + (force >= 6 ? 1 : 0), Whole(12 + 118 * soon), 170 + 620 * late, Whole(4 + 30 * soon), From(1.6, 12), From(1.6, 62), From(5, 46));
    }
    public static int Embers(double force) => Whole(10 + 54 * Towards(force, 4));

    // ---- the note of a number -------------------------------------------------------------------------
    static readonly int[] scale = [0, 2, 4, 7, 9];
    const int Top = 22;
    /// <summary>Which step of the music's scale belongs to a number: D for ten, four octaves up in the end.</summary>
    public static int Step(double n) => Whole(22 * (1 - Math.Exp(-Size(n) / 4.6)));
    static (int Octave, double Pitch) Note(int step) => (step / 5, Math.Pow(2, scale[step % 5] / 12.0));
    /// <summary>1 for a thousand, 2 for a million, 3 for a billion, 4 for a trillion and more; 0 if none was passed.</summary>
    static int Mark(double from, double to) {
        for (int k = 4; k > 0; k--) if (Math.Pow(1000, k) is var least && to >= least && from < least) return k;
        return 0;
    }
    /// <summary>It has passed 100, 1,000, 10,000 …</summary>
    static bool Passed(double from, double to) => Math.Pow(10, Math.Floor(Log(to))) is >= 100 and var mark && from < mark;

    // ---- a whole blow ---------------------------------------------------------------------------------
    const double First = 560, Hang = 220, Settle = 950;
    public const double Strike = 240, Flight = 230;
    /// <summary>What it stands at after each part, and at the end what the boss really loses. Everything that multiplies becomes one factor first, as in the rules.</summary>
    public static double[] Sums(Making b) {
        double sum = b.From, by = 1;
        double[] all = [b.From, .. b.Parts.Select(p => {
            if (p.Hit != 0) (sum, by) = (Math.Max(0, Math.Floor(sum * by + .5) + p.Hit), 1);
            if (p.Times > 0) by *= p.Times;
            return Math.Floor(sum * by + .5);
        })];
        all[^1] = b.Total;
        return all;
    }
    public static Plan Plan(Making b) {
        int many = b.Parts.Count(p => p.Times > 0);
        double times = Math.Min(430, 2300.0 / Math.Max(1, many)), adds = Math.Min(150, 900.0 / Math.Max(1, b.Parts.Count - many)), now = First;
        var at = new double[b.Parts.Count];
        for (int i = 0; i < at.Length; i++) { if (i > 0 || b.Parts[i].Times > 0) now += b.Parts[i].Times > 0 ? times : adds; at[i] = now; }
        var all = Sums(b);
        double size = Size(b.Total), goes = now + Hang + Breath(size);
        double Room(double gap) => Math.Max(40, gap - (gap > 200 ? 80 : 20));
        double[] rolls = [.. at.Select((t, i) => Math.Min(Roll(all[i], all[i + 1]), Room(i + 1 < at.Length ? at[i + 1] - t : Hang + Breath(size))))];
        return new(at, rolls, now, goes, goes + Strike, b.Total > 0 ? Stop(size) : 0, goes + Strike + Settle + Calm(size, b.Last));
    }
    /// <summary>Everything that is heard until it lands: the number has a note, and the bigger it gets the higher that is.</summary>
    public static List<Heard> Score(Making b) {
        var (at, rolls, draws, _, _, _, _) = Plan(b);
        var all = Sums(b);
        var said = new List<Heard>();
        int step = Step(all[0]), times = 0;
        double first = -1;
        if (b.From > 0) said.Add(new("sum", .8, 1, 0, 0));
        for (int k = 0; k < at.Length; k++) {
            var p = b.Parts[k];
            double from = all[k], to = all[k + 1], roll = rolls[k], when = at[k];
            void Say(string name, double volume, double pitch = 1, int tier = 0, double after = 0) => said.Add(new(name, volume, pitch, tier, when + after));
            void Sing(string name, double volume, int note, double after = 0) { var (octave, pitch) = Note(note); Say(name, volume, pitch, octave, after); }
            int was = step;
            if (to > from) step = Math.Min(Top, Math.Max(Step(to), Math.Min(step + 1, Step(to) + 4)));
            if (p.Times > 0) {
                times++;
                if (first < 0) first = when;
                if (p.What == "fury") Say("fury", .9); else Say("times", Math.Min(1, .7 + .08 * times), Math.Pow(2, Math.Min(12, 2 * (times - 1)) / 12.0));
            }
            else if (p.What == "slip") Say("slip", .8);
            else if (p.What == "worm") Say("bite", .8);
            else if (p.Hit < 0) Say("bounce", .8);
            else Sing("add", .8, Math.Min(step, was + 1));
            if (to > from && (p.Times > 0 || step > was + 1)) {
                int low = Math.Max(0, Math.Min(was, step - 3)), many = Math.Min(roll < 100 ? 2 : 9, step - low);
                for (int i = 0; i < many; i++) Sing("pip", .6 + .3 * i / many, low + i * (step - low) / many, roll * Math.Pow(i / (double)many, .8));
                Sing("bell", roll < 100 ? .55 : .9, step, roll);
            }
            if (Mark(from, to) is > 0 and var mark) Say("fanfare", .9, 1, mark - 1, p.Times > 0 ? roll : 0);
            else if (Passed(from, to)) Sing("mark", .8, step, p.Times > 0 ? roll : 0);
        }
        if (times > 2 && draws - first > 500) said.Add(new("riser", .4 + .5 * Towards(Size(b.Total), 4), 2000 / (draws + 100 - first), 0, first));
        if (b.Total > 0) said.Add(new("wind", .5 + .5 * Towards(Size(b.Total), 4), 1, 0, draws));
        return said;
    }
    /// <summary>And when it lands.</summary>
    public static Heard[] Landing(double force, bool last) => [new("blow", .6 + .4 * Towards(force, 2.5), 1, Math.Min(9, Whole(force)), 0), .. last ? [new("fall", .8, 1, Math.Min(3, (int)(force / 2.2)), Stop(force))] : (Heard[])[]];
    /// <summary>His on you; `share`: of your life.</summary>
    public static Heard OnYou(double share) => new("hurt", Math.Min(1, .6 + share), 1, Whole(Pain(share)), 0);
}
