// The achievements on the screen (achievements.tsx, D-131), the card backs, tablecloths and the rest they bring (covers.ts, D-133, D-200), the days in a row
// (D-130) and the trick that decided a game (replay.tsx, D-136). What they are, and when somebody has one, is decided in the
// engine (Achievements.cs, Streak.cs, TurningPoint.cs); here they are kept in the save file and shown. The signs, the backs
// and the cloths are the browser's, taken over by tools/badges.mjs and tools/cloths.mjs.
using System.IO.Compression;
using System.Text.Json;

namespace JestersGambit.Desktop;
using Engine;
using static Draw;

/// <summary>What a game has brought: achievements, and the card backs that came with them or with a boss.</summary>
public sealed record News(string[] Ids, Earnable[] Covers) {
    public static readonly News None = new([], []);
    public bool Any => Ids.Length > 0 || Covers.Length > 0;
}

public static class Honours {
    const string Key = "jg-achievements", OldDays = "jg-daily", OldRun = "jg-bossrun";
    public static readonly Earnable[] Backs = Those("back");
    /// <summary>All card backs, tablecloths, coins, frames for your plate, or titles there are (D-133, D-200).</summary>
    static Earnable[] Those(string kind) => [.. Achieved.Covers.Where(c => c.Kind == kind)];
    /// <summary>"card back", "tablecloth"</summary>
    internal static string KindName(Earnable c) => c.Kind switch { "back" => "card back", "cloth" => "tablecloth", "frame" => "plate", var other => other };

    // ---- what is saved elsewhere ----------------------------------------------------------------------
    static JsonElement? Part(JsonElement? of, string name) => of is { ValueKind: JsonValueKind.Object } o && o.TryGetProperty(name, out var v) ? v : null;
    /// <summary>What the statistics, the story, the daily deal and the Road prove.</summary>
    public static Past Past(App app, Journey? story = null) {
        story ??= app.Save.Way;
        var (days, runs) = (DailyDeal.Load(app), RoadWay.Load(app));
        // The most bosses in one run, also from the time before there were four roads.
        int run = Math.Max(runs.Run?.Bosses ?? 0, runs.Best.Values.Select(b => b.Bosses).DefaultIfEmpty(0).Max());
        try {
            using var doc = JsonDocument.Parse(app.Save[OldRun] ?? "{}");
            if (Part(Part(doc.RootElement, "best"), "bosses") is { ValueKind: JsonValueKind.Number } n && n.TryGetDouble(out double old) && double.IsInteger(old) && old >= 0) run = Math.Max(run, (int)Math.Min(old, Road.Plan(RoadLevel.Medium).Bosses));
        } catch (JsonException) { }
        return new(Stats.Read(app.Save[Counter.Key]), story.Of.ToDictionary(b => b.Key, b => (IReadOnlyDictionary<Difficulty, int>)b.Value.Stars), StreakOf(app, days),
            [.. days.Values.Select(d => d.Result).OfType<DailyResult>()], run, runs.Walked) {
            Losses = story.Of.ToDictionary(b => b.Key, b => b.Value.Losses), Best = runs.Best.ToDictionary(b => b.Key, b => (b.Value.Bosses, b.Value.Points)),
        };
    }
    /// <summary>The days that were played, with those that only the lists of games know: today's, and the one from before the days had four rounds.</summary>
    static PlayedDays Played(App app, SortedDictionary<string, SavedDay> days) => PlayedDays.Read(app.Save[PlayedDays.Key]).With(Daily.ReadDays(app.Save[OldDays])).With(days);
    static Streak StreakOf(App app, SortedDictionary<string, SavedDay> days) => Played(app, days).On(Daily.DayToPlay(days, app.Today()));
    /// <summary>Days in a row with the daily deal, as of now, and the longest streak.</summary>
    public static Streak StreakNow(App app) => StreakOf(app, DailyDeal.Load(app));
    /// <summary>The same for the day of a deal that has just been played.</summary>
    public static Streak StreakWith(App app, string date) => PlayedDays.Read(app.Save[PlayedDays.Key]).With(Daily.ReadDays(app.Save[OldDays])).With(DailyDeal.Load(app)).With([new(date, new([], 0, new(0, 0, 0)))]).On(date);
    /// <summary>Before the days are saved: the list of games may be about to forget its oldest one, this one keeps it.</summary>
    public static void KeepDays(App app, SortedDictionary<string, SavedDay> days) {
        var played = Played(app, DailyDeal.Load(app)).With(days).Text();
        if (played != (app.Save[PlayedDays.Key] ?? "{}")) app.Save[PlayedDays.Key] = played;
    }

    public const float SharedHeight = 60;
    /// <summary>The text for the group chat as it will be copied, in two lines; the signs for the rounds are drawn, because these letters have none.</summary>
    public static void ShowShared(Draw d, Flow f, string text) {
        const float size = 19;
        var lines = text.Split('\n');
        void Say(string t) => f.Add(d.Width(t, size), 24, (x, y) => d.Text(t, x, y + 12, size, Ink));
        Say($"{lines[0]} · {lines[1]}");
        f.Break();
        var bids = lines[2];
        int signs = bids.TakeWhile(c => c is '✅' or '❌').Count();
        if (signs > 0) f.Add(signs * 22, 24, (x, y) => { for (int i = 0; i < signs; i++) Mark(d, x + i * 22, y + 3, bids[i] == '✅'); });
        Say(string.Join(" · ", lines[2..].Select((l, i) => i == 0 ? l[signs..].Trim() : l)));
        f.Break();
    }
    /// <summary>A round whose bid came true, or didn't: a tick on green, a cross on red.</summary>
    static void Mark(Draw d, float x, float y, bool good) {
        d.Sheet(new(x, y, 18, 18), good ? Green : Red, 2, 0);
        if (good) for (int i = 0; i < 9; i++) d.Fill(x + 4 + i, y + (i < 3 ? 8 + i : 14 - i), 2, 3, White);
        else for (int i = 0; i < 9; i++) { d.Fill(x + 4 + i, y + 4 + i, 2, 2, White); d.Fill(x + 4 + i, y + 12 - i, 2, 2, White); }
    }

    // ---- what is kept ---------------------------------------------------------------------------------
    /// <summary>With what older saves prove. Once before the first table, so that it is never taken for something a game brought.</summary>
    public static Achieved Load(App app) => Load(app, Past(app));
    static Achieved Load(App app, Past past) {
        var before = Achieved.Read(app.Save[Key]);
        var after = before.CatchUp(past);
        if (!ReferenceEquals(after, before)) app.Save[Key] = after.Text();
        return after;
    }
    /// <summary>Once: what the old story proves, and then it begins anew (D-206).</summary>
    static void Anew(App app) {
        if (app.Save.OldStory is not { } was) return;
        using var _ = app.Save.Together();
        Load(app, Past(app, was));
        app.Save.BeginAnew();
    }
    /// <summary>At the start: what is yours already, and what you chose to put on last time.</summary>
    public static void Start(App app) { Anew(app); Load(app); foreach (var kind in Kinds) Wear(app, kind); }
    static readonly string[] Kinds = ["back", "cloth", "coin", "frame", "title"];
    static void Wear(App app, string kind) {
        var now = Chosen(app, kind);
        switch (kind) {
            case "back": app.Draw.OwnBack = now; break;
            case "cloth": cloth = now; break;
            case "coin": Coin.Metal = now; break;
            case "frame": frame = now; break;
            default: Title = now is null ? null : Achieved.Covers.First(c => c.Id == now).Name; break;
        }
    }
    /// <summary>Your title, below your name when you meet a boss; null: none.</summary>
    public static string? Title { get; private set; }
    static string? frame;
    public static bool Framing => frame is not null;
    /// <summary>The metal around your own plate, lit from the top left; false: the plain one.</summary>
    public static bool Frame(Draw d, Box b, bool ring) => Framed(d, frame, b, ring);
    static bool Framed(Draw d, string? id, Box b, bool ring) {
        if (id is null) return false;
        Unpack();
        var (light, main, dark) = frames[id];
        if (ring) { d.Fill(b.Grow(2) with { H = b.H + 8 }, Ink); d.Fill(b, "#fff6dd"); }
        d.Fill(b.X, b.Y, b.W, 3, light); d.Fill(b.X, b.Y, 3, b.H, light);
        d.Fill(b.X + 3, b.B - 3, b.W - 3, 3, dark); d.Fill(b.R - 3, b.Y + 3, 3, b.H - 3, dark);
        d.Fill(b.X, b.B - 3, 3, 3, main); d.Fill(b.R - 3, b.Y, 3, 3, main);
        return true;
    }
    /// <summary>What it takes, with the names of the theme.</summary>
    public static string How(Achievement a) => a.Boss is { } b ? Theme.Say(a.How).Replace("{boss}", Theme.Dress(Bosses.ById(b)).Name is var n && n.StartsWith("The ") ? $"the {n[4..]}" : n) : Theme.Say(a.How);
    /// <summary>It is about a boss that you have not come to: so much is said, and no more.</summary>
    public static string? NotMet(App app, Achievement a) => a.Boss is { } b && !Open(app.Save, b) ? $"It has to do with boss {Bosses.All.ToList().FindIndex(x => x.Id == b) + 1} of story mode." : null;

    /// <summary>Looks at a table, as often as you like: what it proves is written down, and what is new is said in a moment that suits.</summary>
    public static void Look(App app, TableSeen seen) => Look(app, seen.Game, a => a.Witness(seen, Past(app)));
    public static void Look(App app, SealedSeen seen) => Look(app, seen.Game, a => a.Witness(seen, Past(app)));
    static void Look(App app, string game, Func<Achieved, Achieved> witness) {
        var before = Achieved.Read(app.Save[Key]);
        var after = witness(before);
        if (ReferenceEquals(after, before)) return;
        app.Save[Key] = after.Text();
        foreach (var id in after.Ids(game)) if (!before.Has(id)) waiting.Enqueue(id);
    }
    /// <summary>An easter egg was found (Secrets.cs), and whoever comes out says so. True the first time.</summary>
    public static bool Found(App app, Egg egg) {
        var before = Load(app);
        var after = before.Find(egg);
        if (ReferenceEquals(after, before)) return false;
        app.Save[Key] = after.Text();
        return true;
    }
    /// <summary>What this game has brought. `beaten`: a boss of the story that fell in it for the first time.</summary>
    public static News Of(App app, string game, string? beaten = null) {
        var all = Achieved.Read(app.Save[Key]);
        var ids = all.Ids(game);
        // Two ways can lead to the same one (D-199): it is new only once.
        var had = Achieved.CoversFor(all.Ever(but: game), [.. app.Save.EverBeaten.Where(b => b != beaten)]);
        return new(ids, [.. Achieved.CoversFor(ids, beaten is null ? [] : [beaten]).Except(had)]);
    }

    // ---- card backs, tablecloths and the rest ---------------------------------------------------------
    static (double At, HashSet<string> Ids)? earned;
    /// <summary>The ids of those that this player has earned. Nothing is written down when one is: it is yours as long as the achievement or the beaten boss is there.</summary>
    static HashSet<string> Earned(App app) {
        if (earned is { } e && app.Ui.Now - e.At is >= 0 and < 500) return e.Ids; // asked in every picture
        var ids = Achieved.CoversFor(Load(app).Ever(), app.Save.EverBeaten).Select(c => c.Id).ToHashSet();
        earned = (app.Ui.Now, ids);
        return ids;
    }
    /// <summary>What is chosen; null: the theme's own. That is also what an unknown name gives, or one that isn't yours (any more). `kind`: as in the browser's keys.</summary>
    public static string? Chosen(App app, string kind) => app.Save[$"jg-{kind}"] is { } id && Earned(app).Contains(id) && Achieved.Covers.Any(c => c.Kind == kind && c.Id == id) ? id : null;
    public static void Choose(App app, string kind, string? id) {
        app.Save[$"jg-{kind}"] = id;
        Wear(app, kind);
    }
    /// <summary>What earns it, in one sentence. A boss you haven't met has no name yet, as on the story page.</summary>
    static string HowTo(App app, Earnable c) => c.Achievement is { } a ? NotMet(app, Achieved.Of(a)) ?? How(Achieved.Of(a)) : Open(app.Save, c.Boss!) ? $"Beat {Theme.Dress(Bosses.ById(c.Boss!)).Name} in story mode." : $"Beat boss {Bosses.All.ToList().FindIndex(b => b.Id == c.Boss) + 1} of story mode.";

    /// <summary>The story has come this far.</summary>
    static bool Open(Save s, string boss) => s.Way.Open(Bosses.ById(boss));

    static string? pointed;
    static string kind = "back";
    public const float PickerHeight = 172;
    static readonly (string Kind, string Label, string Own, string About)[] tabs = [
        ("back", "Card back", "The theme's own", "The card back that goes with the theme."), ("cloth", "Tablecloth", "The theme's own", "The tablecloth that goes with the theme."), ("coin", "Coin", "Gold", "It decides a draw, and Double or Nothing."),
        ("frame", "Your plate", "Plain", "The frame around your own plate at the table."), ("title", "Your title", "None", "It stands below your name when you meet a boss."),
    ];
    /// <summary>Under the themes: one kind of what can be put on, yours to choose and the others with what earns them. Below them the words for the one you point at, or else for the one that is chosen.</summary>
    public static void Pick(App app, Box b) {
        var (d, ui) = (app.Draw, app.Ui);
        float at = b.X;
        foreach (var t in tabs) {
            bool on = t.Kind == kind;
            float tab = d.Width(t.Label, 18) + 28;
            if (ui.Button($"covers:{t.Kind}", new(at, b.Y, tab, 28), on ? "" : t.Label, Desktop.Look.Paper, size: 18, inside: !on ? null : (q, _) => { d.Fill(q.Grow(-3), "#24549c"); d.Text(t.Label, q.Cx, q.Cy, 18, "#fff8e6", .5f); })) app.Then(() => (kind, pointed) = (t.Kind, null));
            at += tab + 7;
        }
        var (_, _, plain, what) = tabs.First(t => t.Kind == kind);
        var list = Those(kind);
        var chosen = Chosen(app, kind);
        string? about = null;
        (string? Id, string Name, Earnable? Cover)[] all = [(null, plain, null), .. list.Select(c => ((string?)c.Id, c.Name, (Earnable?)c))];
        const float gap = 9;
        // Many of them: the name stands in the line below. Few: they needn't be wider than their name.
        bool many = all.Length > 7;
        float w = Math.Min(150, (b.W - gap * (all.Length - 1)) / all.Length);
        for (int i = 0; i < all.Length; i++) {
            var (id, name, cover) = all[i];
            var q = new Box(b.X + i * (w + gap), b.Y + 40, w, 104);
            var key = $"{kind}:{id ?? "own"}";
            bool yours = cover is null || Earned(app).Contains(cover.Id), on = chosen == id;
            if (ui.Hit(key, q)) { if (yours && !on) app.Then(() => { Choose(app, kind, id); app.Sound.Play("page"); }); pointed = key; }
            bool here = ui.Hover(key) || ui.Marked(key);
            if (on) { d.Fill(q.Grow(3) with { H = q.H + 10 }, Ink); d.Fill(q.Grow(3), Gold); }
            d.Sheet(q, here && yours ? "#fffaf0" : yours ? Light : Paper, 3, 0, on ? Ink : Edge);
            if (kind == "title") {
                float high = d.Height(name, 17, w - 12, 1.12f);
                d.Para(name, q.X + 6, q.Cy - high / 2 - (yours ? 0 : 14), w - 12, 17, yours ? Ink : Muted, 1.12f, .5f);
                if (!yours) Lock(d, q.Cx, q.B - 22);
            } else {
                float cy = many ? q.Cy : q.Y + 43;
                Sample(d, kind, id, q.Cx, cy, many ? .36f : .31f, yours ? 1 : .35);
                if (!yours) Lock(d, q.Cx, cy);
                if (!many) d.Text(name, q.Cx, q.B - 15, d.Fit(name, w - 10, 17), yours ? Ink : Muted, .5f);
            }
            ui.Mark(key, q);
            if (here || (about is null && pointed == key && !ui.Keyboard)) about = cover is null ? what : Words(cover, yours);
        }
        string Words(Earnable c, bool yours) => $"{(many ? $"“{c.Name}”" : yours ? "Yours" : "")}{(yours || many ? ": " : "")}{HowTo(app, c)}{(many && yours ? " It is yours." : "")}";
        about ??= chosen is null ? "Good play brings others. Point at one to see how." : Words(list.First(c => c.Id == chosen), true);
        d.Text(about, b.Cx, b.Y + 160, d.Fit(about, b.W, 18), Muted, .5f);
    }
    /// <summary>A card with this back, or a small piece of a table with this cloth, as high as the card. `id` null: the theme's own.</summary>
    internal static void Sample(Draw d, string kind, string? id, float cx, float cy, float z, double a) {
        if (kind == "back") { d.BackAs(id, cx, cy, z, a, z < .2f ? 0 : 6); return; }
        float h = CardH * z * (kind == "cloth" ? .74f : .86f);
        var b = Box.Mid(cx, cy, h * 52 / 35, h);
        using var _ = d.With((float)a);
        if (kind == "coin") { d.Put(Coin.Face(CoinSide.Crown, id), Box.Mid(cx, cy, h, h)); return; }
        if (kind == "frame") {
            var plate = Box.Mid(cx, cy, h * 1.35f, h * .62f);
            if (!Framed(d, id, plate, true)) d.Sheet(plate, "#fff6dd", 3, 4);
            if (z > .2f) d.Text("You", plate.Cx, plate.Cy, 18, Ink, .5f);
            return;
        }
        if (kind == "title") { d.Text("“ ”", cx, cy + h * .16f, h, Muted, .5f); return; }
        d.Fill(b.Grow(z < .2f ? 1 : 2), Ink);
        if (Laid(id ?? "own") is { } name) d.Put(d.Pic(name), b);
    }

    // The cloths are painted by tools/cloths.mjs for every room there is, a file for each theme, because its lamps shine on them.
    static string? cloth;
    static (string Look, byte[] File, Dictionary<string, (int W, int H, int At, int Length)> Index)? linen;
    static readonly HashSet<string> laid = [];
    /// <summary>A picture of that file, unpacked when it is first wanted; its name, or null if there is none.</summary>
    static string? Laid(string what) {
        var look = Theme.Worn;
        var name = $"cloth/{look}/{what}";
        if (laid.Contains(name)) return name;
        if (linen?.Look != look) {
            var file = look == Theme.Old ? "cloths.bin" : $"cloths-{look}.bin";
            if (typeof(Art).Assembly.GetManifestResourceInfo(file) is null) return null; // a theme that has none yet
            var raw = Art.Resource(file);
            int head = BitConverter.ToInt32(raw);
            using var doc = JsonDocument.Parse(raw.AsMemory(4, head));
            linen = (look, raw, doc.RootElement.EnumerateObject().ToDictionary(e => e.Name, e => (e.Value[0].GetInt32(), e.Value[1].GetInt32(), 4 + head + e.Value[2].GetInt32(), e.Value[3].GetInt32())));
        }
        if (!linen!.Value.Index.TryGetValue(what, out var p)) return null;
        using var z = new ZLibStream(new MemoryStream(linen.Value.File, p.At, p.Length), CompressionMode.Decompress);
        using var read = new BinaryReader(z);
        var colours = new int[read.ReadUInt16()];
        for (int i = 0; i < colours.Length; i++) colours[i] = read.ReadInt32();
        var px = new int[p.W * p.H];
        for (int i = 0; i < px.Length; i++) px[i] = colours[read.ReadByte()];
        Art.Add(name, new(p.W, p.H, px));
        laid.Add(name);
        return name;
    }
    /// <summary>The cloth that was chosen, laid over the room's own table. `room`: its picture ("room/1366x768b"), and where it is.</summary>
    public static void Cloth(Draw d, string room, Box b) { if (cloth is { } id && Laid($"{id}/{room["room/".Length..]}") is { } name) d.Put(d.Pic(name), b); }

    /// <summary>A small padlock: not yours yet.</summary>
    static void Lock(Draw d, float cx, float cy) {
        d.Frame(new(cx - 8, cy - 15, 16, 16), 4, Ink);
        d.Sheet(new(cx - 12, cy - 4, 24, 19), Gold, 3, 2);
        d.Fill(cx - 2, cy + 2, 4, 7, Ink);
    }

    // ---- the signs ------------------------------------------------------------------------------------
    static bool unpacked;
    /// <summary>What is done has a tick, also on the way of the story.</summary>
    public static void Tick(Draw d, Box b) { Unpack(); d.Put("sign/tick", b); }
    /// <summary>The drawings, unpacked when somebody wants to see one.</summary>
    static void Unpack() {
        if (unpacked) return;
        unpacked = true;
        using var z = new ZLibStream(new MemoryStream(Art.Resource("honours.bin")), CompressionMode.Decompress);
        using var doc = JsonDocument.Parse(z);
        static Dictionary<char, Color> Colours(JsonElement e) => e.EnumerateObject().ToDictionary(c => c.Name[0], c => (Color)c.Value.GetString()!);
        var palette = Colours(doc.RootElement.GetProperty("palette"));
        // Not yours yet: the sign as if pressed into the parchment.
        var faded = palette.ToDictionary(c => c.Key, c => Color.Hex("#9c8456").Mix("#eddcb0", (.3 * c.Value.R + .6 * c.Value.G + .1 * c.Value.B) / 255));
        static Pixels Painted(string rows, Func<char, Color> of, bool round = false) {
            var lines = rows.Split('\n');
            int w = lines[0].Length, h = lines.Length;
            var px = new int[w * h];
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) if (lines[y][x] is not '.' and var k && of(k) is var c && !(round && x % (w - 1) == 0 && y % (h - 1) == 0)) px[y * w + x] = c.A << 24 | c.B << 16 | c.G << 8 | c.R;
            return new(w, h, px);
        }
        Art.Add("sign/tick", Painted(doc.RootElement.GetProperty("tick").GetString()!, k => palette[k]));
        foreach (var s in doc.RootElement.GetProperty("signs").EnumerateObject()) {
            Art.Add($"sign/{s.Name}", Painted(s.Value.GetString()!, k => palette[k]));
            Art.Add($"sign/{s.Name}/faded", Painted(s.Value.GetString()!, k => faded[k]));
        }
        foreach (var m in doc.RootElement.GetProperty("coins").EnumerateObject()) metals[m.Name] = [.. m.Value.EnumerateArray().Select(c => (Color)c.GetString()!)];
        foreach (var f in doc.RootElement.GetProperty("frames").EnumerateObject()) frames[f.Name] = (f.Value[0].GetString()!, f.Value[1].GetString()!, f.Value[2].GetString()!);
        foreach (var b in doc.RootElement.GetProperty("backs").EnumerateObject()) {
            var own = Colours(b.Value.GetProperty("colours"));
            Art.Add($"back/{b.Name}", Painted(b.Value.GetProperty("rows").GetString()!, k => own.TryGetValue(k, out var c) ? c : palette[k], round: true));
        }
    }
    static readonly Dictionary<string, (Color Light, Color Main, Color Dark)> frames = [];
    static readonly Dictionary<string, Color[]> metals = [];
    /// <summary>The five steps of a metal, from dark to light.</summary>
    public static Color[] MetalOf(string id) { Unpack(); return metals[id]; }
    /// <summary>The picture of a card back, 48 x 70 pixels.</summary>
    public static string BackPicture(string id) { Unpack(); return $"back/{id}"; }
    public static void Sign(Draw d, string id, Box b, bool faded = false) { Unpack(); d.Put($"sign/{id}{(faded ? "/faded" : "")}", b); }

    // ---- what is new, at the edge ---------------------------------------------------------------------
    static readonly Queue<string> waiting = [];
    static (string Id, double Since, bool Left)? note;
    const int NoteMs = 4600, InMs = 260;
    const float NoteW = 196;
    /// <summary>These are shown with the results.</summary>
    public static void Told(IEnumerable<string> ids) {
        if (waiting.Count == 0 && note is null) return;
        var known = ids.ToHashSet();
        var rest = waiting.Where(id => !known.Contains(id)).ToArray();
        waiting.Clear();
        foreach (var id in rest) waiting.Enqueue(id);
        if (note is { } n && known.Contains(n.Id)) note = null;
    }
    /// <summary>
    /// Drawn over everything, once per picture: one small note after the other, at the lower edge beside the page, or at the table when
    /// a round is over and the cards are gone. Never on something that can be pressed, and never on a big part of the table: then it waits.
    /// </summary>
    public static void Notes(App app, bool may, IReadOnlyList<(string Id, Box B)>? parts) {
        if (note is null && waiting.Count == 0) return;
        var (d, now) = (app.Draw, app.Ui.Now);
        if (note is { } old && now - old.Since > NoteMs) note = null;
        if (!may || app.Ui.Top > 0) { if (note is { } n) note = n with { Since = Math.Max(n.Since, now - NoteMs + 1500) }; return; }
        if (note is null && waiting.Count == 0) return;
        var a = Achieved.Of(note?.Id ?? waiting.Peek());
        var with = Achieved.Covers.FirstOrDefault(c => c.Achievement == a.Id) is { } c ? $"with a {KindName(c)}" : null;
        float text = NoteW - 66, tall = d.Height(a.Name, 19, text, 1.1f) + (with is null ? 0 : 18), h = 38 + Math.Max(38, tall) + 8;
        Box At(bool left) => new(left ? 22 : d.W - 22 - NoteW, d.H - 24 - h, NoteW, h);
        bool Free(Box b) => !app.Ui.Things.Select(t => t.B).Concat(parts?.Select(p => p.B) ?? []).Any(t => Math.Min(t.R, b.R) - Math.Max(t.X, b.X) > -6 && Math.Min(t.B, b.B) - Math.Max(t.Y, b.Y) > -6);
        bool left = note?.Left ?? true;
        if (!Free(At(left))) { left = !left; if (!Free(At(left))) { note = null; if (waiting.Count == 0 || waiting.Peek() != a.Id) Again(a.Id); return; } }
        if (note is null) { waiting.Dequeue(); note = (a.Id, now, left); } else if (note.Value.Left != left) note = note.Value with { Left = left };
        double t = now - note.Value.Since;
        float shown = (float)Math.Min(1, Math.Min(t, NoteMs - t) / InMs), ease = 1 - (1 - shown) * (1 - shown);
        using var _ = d.With(shown);
        var b = At(left);
        if (!app.Calm) b = b with { X = b.X + (left ? -1 : 1) * (1 - ease) * 40 };
        d.Sheet(b, Light, 3, 4);
        d.Text("New achievement", b.X + 14, b.Y + 18, 15, Crimson);
        d.Fill(b.X + 12, b.Y + 30, b.W - 24, 2, Edge);
        Sign(d, a.Id, new(b.X + 12, b.Y + 39, 36, 36));
        float y = b.Y + 39 + Math.Max(0, (36 - tall) / 2);
        y += d.Para(a.Name, b.X + 56, y, text, 19, Ink, 1.1f);
        if (with is not null) d.Text(with, b.X + 56, y + 9, 15, Muted);
    }
    static void Again(string id) { string[] rest = [id, .. waiting]; waiting.Clear(); foreach (var x in rest) waiting.Enqueue(x); }

    // ---- with the results -----------------------------------------------------------------------------
    /// <summary>Room for this many; the rest is on the page.</summary>
    const int Shown = 3;
    static (float W, float H) Item(Draw d, Achievement a, float w, bool brief) => (w, brief ? 40 : Math.Max(40, 22 + d.Height(How(a), 15, w - 46, 1.12f)));
    /// <summary>What a game has brought, with its results: quiet, and only if there is something new. Returns how high it is; `d` null: only that. `brief`: without what it was for.</summary>
    public static float Results(Draw d, News news, float cx, float y, float w, bool brief, bool draw) {
        if (!news.Any) return 0;
        float top = y;
        var all = news.Ids.Take(Shown).Select(Achieved.Of).ToArray();
        void Line(string text, float size, Color c, float high) { high = Math.Max(high, d.Height(text, size, w, 1.2f) + 4); if (draw) d.Para(text, cx - w / 2, y + (high - d.Height(text, size, w, 1.2f)) / 2, w, size, c, 1.2f, .5f); y += high; }
        if (all.Length > 0) {
            Line(news.Ids.Length > 1 ? "New achievements" : "New achievement", 17, Muted, 22);
            // Beside each other, each as wide as its words need.
            const float gap = 22;
            float most = Math.Min(290, (w - gap * (all.Length - 1)) / all.Length), h = all.Max(a => Item(d, a, most, brief).H);
            float[] wide = [.. all.Select(a => Math.Min(most, 46 + Math.Max(d.Width(a.Name, 19), brief ? 0 : d.Lines(How(a), 15, most - 46).Max(l => d.Width(l, 15))) + 1))];
            float x = cx - (wide.Sum() + gap * (all.Length - 1)) / 2;
            if (draw) for (int i = 0; i < all.Length; i++) {
                Sign(d, all[i].Id, new(x, y + 2, 36, 36));
                d.Text(all[i].Name, x + 46, brief ? y + 20 : y + 10, d.Fit(all[i].Name, most - 46, 19), Ink);
                if (!brief) d.Para(How(all[i]), x + 46, y + 21, most - 46, 15, Muted, 1.12f);
                x += wide[i] + gap;
            }
            y += h;
            if (news.Ids.Length > Shown) Line($"and {news.Ids.Length - Shown} more, on the page Achievements", 16, Muted, 22);
        }
        if (news.Covers.Length > 0) Line($"New in the Settings: {string.Join(", ", news.Covers.Select(c => $"{KindName(c)} {{b “{c.Name}”}}"))}", 17, Ink, 24);
        return y + 6 - top;
    }
}

/// <summary>All of them: yours in colour with what they brought, the others with what they take. (In the browser they stand below the statistics.)</summary>
public sealed class HonoursPage : Page {
    Achieved mine;
    readonly Past past;
    float pos, want, tall;
    /// <summary>Sixty of them in one list are too many to look through (D-199): five parts, one at a time. Left and right turn the page.</summary>
    static string group = "cards";
    public HonoursPage(App app) : base(app) { past = Honours.Past(app); mine = Honours.Load(app); lies = (app.Ui.Mx, app.Ui.My); }
    void Turn(string to) { if (to == group) return; group = to; pos = want = 0; App.Sound.Play("page"); }
    protected override float Breadth => Math.Min(D.W - 180, 1240);

    protected override void Inside() {
        float left = D.W / 2 - Breadth / 2 + 30, right = D.W / 2 + Breadth / 2 - 30;
        int have = mine.Ids().Length, all = Achieved.All.Length;
        float name_ = Back(() => App.Go(new Home(App)), left: left), w = name_ - left + D.Text("Achievements", name_, Top + 22, 40, Ink);
        var count = $"{have} of {all}";
        float cw = D.Width(count, 20) + 24;
        D.Sheet(new(left + w + 16, Top + 7, cw, 32), have == all ? Gold : Light, 2, 0);
        D.Text(count, left + w + 28, Top + 23, 20, Ink);
        float at = left, wide = (right - left + 10) / Achieved.Groups.Length - 10;
        foreach (var (id, name) in Achieved.Groups) {
            var its = Achieved.All.Where(a => a.Group == id).ToArray();
            bool on = id == group;
            var words = $"{its.Count(a => mine.Has(a.Id))} of {its.Length}";
            Press($"honours:{id}", new(at, Top + 56, wide, 38), "", () => Turn(id), Desktop.Look.Paper, inside: (q, _) => {
                if (on) D.Fill(q.Grow(-3), "#4b2a55");
                float nw = D.Width(name, 20), all_ = nw + 10 + D.Width(words, 16), x = q.Cx - all_ / 2;
                D.Text(name, x, q.Cy, 20, on ? Gold : Ink); D.Text(words, x + nw + 10, q.Cy + 1, 16, on ? Gold : Muted);
            });
            at += wide + 10;
        }
        var part = Achieved.All.Where(a => a.Group == group).ToArray();
        bool among = Ui.Keyboard && Ui.Focus?.StartsWith("honour:") == true;
        if (among) Step(part); else if (Ui.Pressed(Key.Right) || Ui.Pressed(Key.Left)) {
            int now = Array.FindIndex(Achieved.Groups, g => g.Id == group), next = (now + (Ui.Pressed(Key.Right) ? 1 : Achieved.Groups.Length - 1)) % Achieved.Groups.Length;
            Turn(Achieved.Groups[next].Id);
        }
        Press("covers", new(right - 190, Top, 190, 44), "Things to put on", () => App.Go(SettingsPage.Backs(App, () => App.Go(new HonoursPage(App)))), Desktop.Look.Paper);

        var view = new Box(left, Top + 106, right - left, Bottom - (Top + 106));
        const float gap = 12;
        float tile = (view.W - 26 - gap * (Across - 1)) / Across, far = Math.Max(0, tall - view.H);
        Keys(far);
        if (show is { } to_ && spots.TryGetValue(to_, out var spot)) { want = Math.Clamp(want, spot.Y + spot.H + 14 - view.H, spot.Y - 6); show = null; }
        if (Ui.Active && Ui.Rolled != 0) want -= Ui.Rolled * 90;
        want = Math.Clamp(want, 0, far);
        pos = App.Calm || Math.Abs(want - pos) < .5f ? want : pos + (want - pos) * (1 - MathF.Exp(-(float)Ms / 70));
        D.Clip(view);
        float y = view.Y - pos + 2;
        (Achievement What, Box At)? seen = null;
        for (int i = 0; i < part.Length; i += Across) {
            var row = part.Skip(i).Take(Across).ToArray();
            float h = row.Max(a => Tile(a, 0, 0, tile, 0));
            for (int k = 0; k < row.Length; k++) {
                var (id, b) = ($"honour:{row[k].Id}", new Box(view.X + k * (tile + gap), y, tile, h));
                spots[row[k].Id] = (y - view.Y + pos, h);
                // Only what is in sight can be pointed at; what the keys have chosen comes into sight.
                float from = Math.Max(b.Y, view.Y), to0 = Math.Min(b.B, view.B);
                if (to0 - from > 4) { if (Ui.Hit(id, b with { Y = from, H = to0 - from }) && row[k].Id == "poke" && Secrets.Poked(App)) mine = Honours.Load(App); } else if (Ui.Marked(id)) Ui.Hit(id, b with { Y = Math.Clamp(b.Y, view.Y, view.B - 10), H = 10 }); else continue;
                bool here = Ui.Hover(id) || Ui.Marked(id);
                Tile(row[k], b.X, y, tile, h, here);
                if (b.Y >= view.Y - 1 && b.B <= view.B + 1) Ui.Mark(id, b);
                if (here && to0 - from > 4) seen = (row[k], b);
            }
            y += h + 11;
        }
        tall = y - (view.Y - pos);
        D.Unclip();
        if (far > 0 && Ui.Scrollbar("scroll", new(view.R - 14, view.Y, 14, view.H), pos, view.H, tall, false) is { } to) want = pos = to;
        // Not for a mouse that only lies there since the page before.
        if (Ui.Keyboard || (Ui.Mx, Ui.My) != lies) lies = (-1, -1); else seen = null;
        if (seen is { } s && Ui.Active) Where(s.What, s.At);
    }
    const int Across = 3;
    (float, float) lies;
    /// <summary>Where each of them stands on the whole list, and the one that has to come into sight.</summary>
    readonly Dictionary<string, (float Y, float H)> spots = [];
    string? show;
    /// <summary>The arrows lead from one to the next, and from the first row up to the parts.</summary>
    void Step(Achievement[] part) {
        int i = Array.FindIndex(part, a => $"honour:{a.Id}" == Ui.Focus), last = part.Length - 1, to = i;
        if (i < 0) return;
        if (Ui.Pressed(Key.Right)) to = Math.Min(i + 1, last);
        if (Ui.Pressed(Key.Left)) to = Math.Max(i - 1, 0);
        if (Ui.Pressed(Key.Down)) to = i / Across == last / Across ? i : Math.Min(i + Across, last);
        if (Ui.Pressed(Key.Up)) { if (i < Across) { Ui.Choose($"honours:{group}"); return; } to = i - Across; }
        if (to != i) Ui.Choose($"honour:{show = part[to].Id}");
    }
    static string SignOf(string place) => place switch { "free" => "round", "sealed" => "extreme", _ => place };
    /// <summary>Where it can be had, and what the table has to be like for it (D-208). One that is still a secret doesn't say.</summary>
    void Where(Achievement a, Box tile) {
        bool hidden = mine.Hides(a) && Honours.NotMet(App, a) is null;
        var words = hidden ? "That is a part of the secret." : a.Where.Length == 0 ? "In no game. It was hidden on a page." : a.When;
        string[] places = hidden ? [] : a.Where;
        const float size = 18, line = 30, pad = 17;
        float[] col = [.. Enumerable.Range(0, 2).Select(c => places.Where((_, i) => i % 2 == c).Select(p => 32 + D.Width(Achieved.Places[p], size)).DefaultIfEmpty(0).Max())];
        float rows = (places.Length + 1) / 2, inner = Math.Max(Math.Max(col[0] + (col[1] > 0 ? 22 + col[1] : 0), words is null ? 0 : D.Width(words, size)), 60);
        float w = inner + 2 * pad, h = 40 + rows * line + (words is null ? 0 : 27) + 12, x = Math.Clamp(tile.Cx - w / 2, 14, D.W - w - 14), y = tile.B + 8 + h > D.H - 10 ? tile.Y - 10 - h : tile.B + 8;
        var b = new Box(x, y, w, h);
        D.Sheet(b, Light, 3, 4);
        D.Text(hidden || places.Length == 0 ? "Where?" : "Where", x + pad, y + 22, 20, Crimson);
        y += 40;
        for (int i = 0; i < places.Length; i++) {
            float left = x + pad + i % 2 * (col[0] + 22), cy = y + i / 2 * line + line / 2 - 2;
            Guide.Sign(D, SignOf(places[i]), new(left, cy - 12, 24, 24));
            D.Text(Achieved.Places[places[i]], left + 32, cy, size, Ink);
        }
        if (words is not null) D.Text(words, x + pad, y + rows * line + 11, size, Ink);
        Ui.Covered(b);
    }
    /// <summary>The first arrow down goes into the list, to what is in sight.</summary>
    void Keys(float far) {
        if (!(Ui.Keyboard && Ui.Focus?.StartsWith("honour:") == true) && spots.Count > 0 && Ui.Pressed(Key.Down) && Achieved.All.FirstOrDefault(a => a.Group == group && spots.TryGetValue(a.Id, out var s) && s.Y >= pos - 4) is { } first) Ui.Choose($"honour:{show = first.Id}");
        if (Ui.Pressed(Key.PageDown)) want += 400;
        if (Ui.Pressed(Key.PageUp)) want -= 400;
        if (Ui.Pressed(Key.Home)) want = 0;
        if (Ui.Pressed(Key.End)) want = far;
    }
    /// <summary>One plate; returns how high it has to be. `h` 0: only that.</summary>
    float Tile(Achievement a, float x, float y, float w, float h, bool here = false) {
        bool yours = mine.Has(a.Id), draw = h > 0;
        var stranger = yours ? null : Honours.NotMet(App, a);
        bool hidden = mine.Hides(a) || stranger is not null;
        var ink = yours ? Ink : Muted;
        if (draw && a.Id == "poke") x += Secrets.Sway(App, "poke") * 3; // it moves a little when it is poked (Secrets.cs)
        if (draw) { if (yours) D.Sheet(new(x, y, w, h), here ? "#fff6dd" : Light); else { if (here) D.Fill(new Box(x, y, w, h), "#fff6dd"); D.Frame(new(x, y, w, h), 3, Edge); } }
        const float size = 16.5f;
        float tx = x + 62, tw = w - 62 - 14, at = y + 11;
        if (draw) Honours.Sign(D, hidden ? "hidden" : a.Id, new(x + 14, y + 13, 36, 36), !yours);
        var name = stranger is not null ? "Somebody you will meet" : hidden ? "Still a secret" : a.Name;
        if (draw) {
            float nw = D.Text(name, tx, at + 10, D.Fit(name, tw - 26, 20), ink);
            if (yours) D.Put("sign/tick", new(tx + nw + 8, at + 3, 18, 14));
        }
        at += 22;
        var how = stranger ?? (hidden ? Theme.Say(a.Hint!) : Honours.How(a));
        at += draw ? D.Para(how, tx, at, tw, size, ink, 1.16f) : D.Height(how, size, tw, 1.16f);
        if (!yours && mine.WayTo(a.Id, past) is { } way) {
            at += 5;
            if (draw) {
                var bar = new Box(tx, at + 2, 150, 13);
                D.Sheet(bar, Paper, 2, 0);
                D.Fill(bar.X + 2, bar.Y + 2, (bar.W - 4) * way.Done / way.Of, bar.H - 4, Green);
                D.Text($"{way.Done} of {way.Of}", bar.R + 10, bar.Cy, 16, Muted);
            }
            at += 18;
            if (way is { Left: { Length: > 0 } left, Done: > 0 }) { var still = $"Still to play: {string.Join(", ", left)}"; at += draw ? D.Para(still, tx, at, tw, 15, Muted, 1.16f) : D.Height(still, 15, tw, 1.16f); }
        }
        if (Achieved.Covers.FirstOrDefault(c => c.Achievement == a.Id) is { } cover) {
            at += 4;
            if (draw) {
                float from = cover.Kind switch { "cloth" => 50, "frame" => 46, "coin" => 36, "title" => 0, _ => 30 };
                if (from > 0) Honours.Sample(D, cover.Kind, cover.Id, tx + (from - 8) / 2, at + 15, .14f, yours ? 1 : .4);
                var words = yours ? $"Brought you the {Honours.KindName(cover)} “{cover.Name}”" : $"Brings a {Honours.KindName(cover)}";
                D.Text(words, tx + from, at + 15, D.Fit(words, tw - from, 15.5f), yours ? Crimson : Muted);
            }
            at += 32;
        }
        return Math.Max(62, at - y + 11);
    }
}

public sealed partial class Table {
    // ---- what this game brings ------------------------------------------------------------------------
    /// <summary>What was looked at last.</summary>
    (int Round, Phase Phase, int Tricks, int Rounds, bool Over, bool Won) glance = (-1, 0, 0, 0, false, false);
    string? unbeaten;
    /// <summary>Looks at the table after every trick and round, and at the end. (Online it is done where the server's words come in: Net in Online.cs.)</summary>
    void Honour() {
        if (tutor is not null || replay is not null) return;
        if (fight is null) Remember();
        if (counter is null) return;
        var at = (g.Round, g.Phase, g.Tricks.Count, g.History.Count, Over, fight?.Won == true);
        if (at == glance) return;
        // The story writes a beaten boss down as soon as the battle is over: this is how it was before.
        if (fight is not null && road is null && glance.Round < 0 && !Over && !app.Save.EverBeaten.Contains(fight.Boss.Id)) unbeaten = fight.Boss.Id;
        glance = at;
        var seen = new TableSeen(counter.Id, counter.Against, v) {
            Bots = fight is not null ? null : [.. g.Players.Where((p, s) => s != me && p.Bot).Select(p => bots(p.Id).Item1)],
            Battle = fight is null ? null : new(fight.Boss.Id, fight.Level, Over ? fight.Won ? Math.Max(1, fight.Stars) : 0 : null, road?.At.Seen, fight.State),
        };
        Honours.Look(app, seen);
    }
    /// <summary>The cards are gone and nobody has to do anything in a hurry: a note may come.</summary>
    public bool Rests => Results && !Tossing && now - ResultsAt > 900;

    News? news;
    TurningPoint? decided;
    bool searched, brief;
    /// <summary>What comes below the rows of a finished game: the trick that decided it, and what is new. Returns its height; `spare`: how much room there is before the rows have to move together.</summary>
    float Extras(float w, float spare) {
        if (!Over || tutor is not null || road is { Betting: true }) return 0;
        var id = net is not null ? got?.Id : counter?.Id;
        news ??= id is null ? News.None : Honours.Of(app, $"{id}:{v.Players[v.You].Id}", fight?.Won == true ? unbeaten : null);
        if (!searched) { searched = true; decided = fight is null ? memory.Point(v) : null; }
        Honours.Told(news.Ids);
        float line = decided is null ? 0 : 40, full = Honours.Results(d, news, 0, 0, w, false, false);
        brief = line + full > spare;
        return line + (brief ? Honours.Results(d, news, 0, 0, w, true, false) : full);
    }
    /// <summary>Draws it; returns where it ends.</summary>
    float Extras(float cx, float y, float w) {
        if (!Over || tutor is not null || road is { Betting: true }) return y;
        if (decided is { } p) {
            var words = $"Round {p.Round}, {InWords(p)}";
            float size = d.Fit(words, w - 100, 19), tw = d.Width(words, size), x = cx - (tw + 12 + 84) / 2;
            d.Text(words, x, y + 18, size, Ink);
            if (MayReplay(p) && ui.Button("watch", new(x + tw + 12, y + 2, 84, 30), "Watch", size: 17)) then = () => Replay(p);
            y += 40;
        }
        return y + Honours.Results(d, news ?? News.None, cx, y, w, brief, true);
    }

    // ---- the trick that decided it (replay.tsx, decided.ts) -------------------------------------------
    readonly Memory memory = new();
    /// <summary>The table as it stood when a trick began, and online after every card of it: there the other hands are unknown, and nobody can play them again.</summary>
    readonly Dictionary<(int Round, int Trick), List<Game>> stages = [];
    Game? remembered;
    void Remember() {
        if (ReferenceEquals(remembered, g)) return;
        remembered = g;
        memory.Look(v);
        if (g.Round == 1 && g.Phase is Phase.Bidding or Phase.ChooseTrump) { stages.Clear(); (searched, news) = (false, null); }
        if (g.Phase == Phase.Playing && g.Table.Count == 0) stages[(g.Round, g.Tricks.Count)] = [g];
        if (net is null) return;
        if (g.Phase == Phase.Playing && g.Table.Count > 0 && stages.TryGetValue((g.Round, g.Tricks.Count), out var now)) now.Add(g);
        if (g.Table.Count == 0 && g.Tricks.Count > 0 && stages.TryGetValue((g.Round, g.Tricks.Count - 1), out var last)) last.Add(g);
    }
    /// <summary>"Ana's Jester breaks Ben's bid", "a Sorcerer saves your bid".</summary>
    string InWords(TurningPoint p) {
        var name = p.Card is { } c ? c.IsNumber ? $"{Art.Of(c.Suit).Name} {c.Rank}" : c.Kind == Kind.Wizard ? "Sorcerer" : "Jester" : null;
        var what = name is null ? "one trick too many" : p.By == p.Bidder ? Theme.Say($"{("AEIOU".Contains(name[0]) ? "an" : "a")} {name}") : $"{Whose(p.By!.Value)} {Theme.Say(name)}";
        return $"{what} {(p.Saves ? "saves" : "breaks")} {Whose(p.Bidder)} bid";
    }
    string Otherwise(TurningPoint p) => g.InTeams ? $"Otherwise {(g.TeamOf(p.Instead) == g.TeamOf(me) ? "your" : $"{NameOf(p.Instead)}'s")} team would have won." : $"Otherwise {(p.Instead == me ? "you" : NameOf(p.Instead))} would have won.";
    /// <summary>Whether it was seen from its first card to its last.</summary>
    bool MayReplay(TurningPoint p) => stages.TryGetValue((p.Round, p.Trick), out var s) && (net is null || s.Count == g.Seats + 1);
    void Replay(TurningPoint p) {
        var stage = stages[(p.Round, p.Trick)];
        var t = new Table(app, stage[0], bots, title, () => { }) { replay = new(this, p, memory[p.Round].Tricks[p.Trick]!.Cards, memory[p.Round].Tricks.Count, stage) };
        t.Rest();
        app.Go(t); // (which also silences the cards that this table thinks were just dealt)
    }

    /// <summary>A trick that is shown once more, card by card, at a table of its own, so that cards, places, sounds and the quiet version for less motion are the table's. `From`: the one with the results.</summary>
    sealed record Rerun(Table From, TurningPoint Point, Played[] Cards, int Of, List<Game> Stage);
    Rerun? replay;
    /// <summary>How many of its cards lie there, and when the next one comes.</summary>
    int laid;
    double layAt;
    /// <summary>A picture of such a table: seats, trump, bids and the trick; instead of a hand the words and two buttons.</summary>
    void Rerunning(double ms) {
        var r = replay!;
        (before, now) = (now, ui.Now);
        for (int i = 0; i < soon.Count; i++) if (now >= soon[i].At) { var go = soon[i].Go; soon.RemoveAt(i--); go(); }
        Prepare();
        moves.Clear();
        Parts.Clear();
        bool many = g.Seats > 6, more = g.InTeams || (g.Mods & (Mods.Chaos | Mods.SideBets | Mods.DoubleEdge)) != 0;
        l = Layout.For(g.Seats, d.W, d.H, false, many ? 158 : g.Seats > 4 ? 212 : 244, (many ? 54 : 61) + (more ? 22 : 0), 128);
        Grow(ms);
        if (layAt == 0) layAt = now + 1100;
        if (laid < r.Cards.Length && now >= layAt) {
            var (seat, card) = r.Cards[laid];
            var next = net is null && r.Stage.Count == 1 ? g.Apply(seat, new Move.Play(card)) : r.Stage[laid + 1];
            Throw(seat, card);
            Take(next);
            (laid, layAt) = (laid + 1, now + 1100);
        }
        // The finished trick stays.
        if (done is { } t && now + 100 > t.SweepAt) done = t with { SweepAt = now + 100, GoneAt = now + 100 + SweepMs };
        Shake();
        Room();
        Stakes();
        for (int k = g.Seats - 1; k >= 0; k--) Seat((me + k) % g.Seats);
        Trick();
        d.TornEdge(new(16, 16, d.W - 32, d.H - 32), 16);
        var round = $"Round {g.Round} / {g.Config.Rounds}";
        float w = d.Width(round, 24) + 24;
        d.Sheet(new(27, 27, w, 38), Light, 3, 4);
        d.Text(round, 39, 46, 24, Ink);
        BidMeter(Trump(27 + w + 14) + 12);
        app.Particles.Show(false);
        // What it was, and what would have been.
        var what = r.From.InWords(r.Point);
        what = char.ToUpperInvariant(what[0]) + what[1..];
        var sub = laid == r.Cards.Length && done is not null && now >= done.SaidAt ? r.From.Otherwise(r.Point) : $"Trick {r.Point.Trick + 1} of {r.Of}";
        float size = d.Fit(what, d.W - 140, 27), wide = Math.Max(420, Math.Max(d.Width(what, size), d.Width(r.From.Otherwise(r.Point), 19)) + 60);
        var b = new Box(d.W / 2 - wide / 2, d.H - 168, wide, 138);
        Parts.Add(("words", b));
        d.Sheet(b, Paper, 3, 4);
        d.Text(what, b.Cx, b.Y + 25, size, Ink, .5f);
        d.Text(sub, b.Cx, b.Y + 54, 19, Muted, .5f);
        if (ui.Button("again", new(b.Cx - 116, b.B - 60, 110, 44), "Again", Desktop.Look.Gold)) then = () => r.From.Replay(r.Point);
        if (ui.Button("close", new(b.Cx + 6, b.B - 60, 110, 44), "Close") || ui.Shut()) then = r.From.Return;
        ui.First("again");
        Popup();
        var act = then;
        then = null;
        act?.Invoke();
    }
}

public sealed partial class SealedTable {
    readonly string game;
    int looked;
    /// <summary>Looks at the table after every round; what is new comes as a note at the edge.</summary>
    void Honour() {
        if (v.History.Count == looked) return;
        looked = v.History.Count;
        Honours.Look(app, new SealedSeen(game, v.Players[me].Id, Opponents.Bots, Over, v.Winners.Contains(me), [.. v.History.Select(r => (r.Round, r.Doomsayer == me, r.Took[me].Coloured, r.Penalty[me]))]));
    }
    public bool Rests => Results && now - scoresAt > 900;
}
