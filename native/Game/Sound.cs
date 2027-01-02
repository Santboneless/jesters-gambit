// Sound and music (fx/audio.ts), mixed here: SDL asks for the next hundredths of a second, and gets every sound that is
// playing, and the music: layers of one piece with the same bars (D-210). Where you are only makes some of them louder and others
// quieter; which ones, stands in the files of the music, taken from fx/score.ts. The music steps aside for a while when a card is played (it "ducks").
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace JestersGambit.Desktop;
using static Sdl;

/// <summary>The same settings as in the browser version, under the same key of the save file. `Band` is who plays the music where a theme has several; empty: its first.</summary>
public sealed record SoundSettings(bool Muted, double Volume, bool Music, double MusicVolume, string Band = "", bool Effects = true, double EffectsVolume = 1, bool Signals = true, double SignalsVolume = 1) {
    const string Key = "wizard.sound.v2";
    public static SoundSettings Load(Save save) {
        var s = new SoundSettings(false, .7, true, .6);
        try {
            using var doc = JsonDocument.Parse(save[Key] ?? "{}");
            var r = doc.RootElement;
            double Part(string n, double d) => r.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number ? Math.Clamp(v.GetDouble(), 0, 1) : d;
            bool Yes(string n, bool d) => r.TryGetProperty(n, out var v) ? v.ValueKind == JsonValueKind.True || (v.ValueKind != JsonValueKind.False && d) : d;
            return new(Yes("muted", false), Part("volume", s.Volume), Yes("music", true), Part("musicVolume", s.MusicVolume), r.TryGetProperty("band", out var b) && b.ValueKind == JsonValueKind.String ? b.GetString()! : "",
                Yes("effects", true), Part("effectsVolume", 1), Yes("signals", true), Part("signalsVolume", 1));
        } catch (Exception e) when (e is JsonException or InvalidOperationException) { return s; }
    }
    public void Store(Save save) {
        static string N(double v) => Math.Round(v, 2).ToString(System.Globalization.CultureInfo.InvariantCulture);
        static string B(bool v) => v ? "true" : "false";
        save[Key] = $$"""{"muted":{{B(Muted)}},"volume":{{N(Volume)}},"music":{{B(Music)}},"musicVolume":{{N(MusicVolume)}},"effects":{{B(Effects)}},"effectsVolume":{{N(EffectsVolume)}},"signals":{{B(Signals)}},"signalsVolume":{{N(SignalsVolume)}},"band":"{{JsonEncodedText.Encode(Band)}}"}""";
    }
    public bool Off => Muted || Volume == 0;
    /// <summary>How loud a group of sounds is (D-212): what happens at the table and in a fight, or the signals.</summary>
    public float Loud(bool signal) => signal ? Signals ? (float)(SignalsVolume * SignalsVolume) : 0 : Effects ? (float)(EffectsVolume * EffectsVolume) : 0;
}

public sealed unsafe class Sound {
    const int Rate = 44100;
    /// <summary>One recording: where it lies in the file, how loud it is played, when a card's slap comes in it (seconds), and how far the music steps aside for how long.</summary>
    sealed class Clip { public string Name = ""; public byte* Data; public int Samples, Channels, Rate; public float Gain; public double Slap; public (float To, double Seconds)? Duck; public short[]? Pcm; /// <summary>Of a layer of the music: how loud it is in which mood, whose it is, and how many beats it has.</summary>
        public Dictionary<string, float> At = []; public int Band, Beats; }
    sealed class Voice { public required Clip Clip; public long Start; public double At, Step; public float Left, Right, Fade = 1; public bool Stop, Signal; public object? Tag; }
    /// <summary>Buttons, pages, your turn and the jingles (SIGNALS in fx/audio.ts); all the others are effects.</summary>
    static readonly HashSet<string> signals = ["page", "click", "toggle", "select", "error", "turn", "round-good", "round-bad", "round-start", "game-over", "trick-won"];

    /// <summary>The characters' own sounds ("card/7") are the theme's, and those of an entrance where it has its own.</summary>
    Dictionary<string, Clip[]> clips;
    /// <summary>Who can play in which theme: each has its layers in `music`. A theme's first one plays until the player chooses another (D-125).</summary>
    static readonly (string Theme, string Id, string Name)[] bands = [(Theme.Old, "tavern", "Tavern band"), ("clockwork", "clockwork", "Steam machine"), ("clockwork", "airship", "Airship band")];
    int band;
    readonly Clip[] music;
    readonly List<Voice> voices = [];
    readonly object gate = new();
    readonly Save save;
    uint device;
    static Sound? it; // whom SDL asks
    long clock;
    /// <summary>Somebody listens: a device, or the test robot that writes it down.</summary>
    public bool On { get; private set; }

    /// <summary>Seconds of sound that have been asked for.</summary>
    public double Heard => clock / (double)Rate;

    SoundSettings settings;
    public SoundSettings Settings { get => settings; set { if (settings == value) return; lock (gate) settings = value; value.Store(save); Band(); } }
    public void Toggle() { bool off = Settings.Off; Settings = Settings with { Muted = !off, Volume = off && Settings.Volume == 0 ? .7 : Settings.Volume }; if (off) Play("select", 30); }

    public Sound(Save save) {
        this.save = save;
        settings = SoundSettings.Load(save);
        clips = Read([]);
        music = [.. bands.SelectMany((b, i) => { var all = Open(i == 0 ? "music.bin" : $"music-{b.Id}.bin"); foreach (var c in all) c.Band = i; return all; })];
        (tuneGain, tuneAim, frames, frameAt) = (new float[music.Length], new float[music.Length], [.. music.Select(_ => new short[FrameLength * 2])], [.. music.Select(_ => -1)]);
        Band();
    }
    /// <summary>All sounds with those of the characters on the cards; those that are in `known` already stay as they are.</summary>
    static Dictionary<string, Clip[]> Read(Dictionary<string, Clip[]> known) {
        // Known is the same recording, not only the same name: that may have been another theme's.
        var all = Open("sounds.bin").Concat(Open("entrances.bin")).GroupBy(c => c.Name).ToDictionary(g => g.Key, g => known.TryGetValue(g.Key, out var k) && k[0].Data == g.First().Data ? k : g.ToArray());
        if (Art.Cast.Look is var look && look != Theme.Old) foreach (var c in Open($"sounds-{look}.bin").Concat(Open($"entrances-{look}.bin"))) all[c.Name] = [c];
        return all;
    }
    /// <summary>Another theme is worn: its characters are unpacked beside the game, the old ones are let go.</summary>
    public void Dress() { clips = Read(clips); Band(); if (On) Unpack(); }
    /// <summary>The theme's own band, the chosen one if it has several, or the old one if it has none. It is the player's theme, also while somebody teaches with the old cards.</summary>
    void Band() {
        int one = Array.FindIndex(bands, b => b.Theme == Theme.Worn && b.Id == settings.Band);
        band = one >= 0 ? one : Math.Max(0, Array.FindIndex(bands, b => b.Theme == Theme.Worn));
    }
    /// <summary>Who can play in the theme that is worn, and whether they do.</summary>
    public (string Id, string Name, bool Plays)[] Bands => [.. bands.Select((b, i) => (b, i)).Where(x => x.b.Theme == Theme.Worn).Select(x => (x.b.Id, x.b.Name, x.i == band))];
    void Unpack() { var all = clips; Task.Run(() => { foreach (var c in all.Values.SelectMany(x => x)) Unpacked(c); }); }
    /// <summary>Opens the loudspeaker. Without one the game goes on in silence.</summary>
    public void Start() {
        it = this;
        Spec want = new() { Freq = Rate, Format = 0x8120, Channels = 2, Samples = 1024, Callback = (nint)(delegate* unmanaged[Cdecl]<nint, byte*, int, void>)&Next }, have;
        if (SDL_InitSubSystem(0x10) != 0 || (device = SDL_OpenAudioDevice(null, 0, &want, &have, 0)) == 0) { save.Log($"no sound: {Marshal.PtrToStringUTF8(SDL_GetError())}"); return; }
        On = true;
        SDL_PauseAudioDevice(device, 0);
        // The sounds are unpacked beside the first pictures.
        Unpack();
    }
    [StructLayout(LayoutKind.Sequential)] struct Spec { public int Freq; public ushort Format; public byte Channels, Silence; public ushort Samples, Padding; public uint Size; public nint Callback, User; }
    [DllImport("SDL2")] static extern int SDL_InitSubSystem(uint flags);
    [DllImport("SDL2")] static extern uint SDL_OpenAudioDevice(byte* name, int capture, Spec* want, Spec* have, int changes);
    [DllImport("SDL2")] static extern void SDL_PauseAudioDevice(uint device, int pause);
    [DllImport("SDL2")] static extern void SDL_CloseAudioDevice(uint device);
    public void Close() { if (device != 0) SDL_CloseAudioDevice(device); On = false; it = null; }

    [UnmanagedCallersOnly(CallConvs = [typeof(CallConvCdecl)])]
    static void Next(nint user, byte* stream, int bytes) {
        var to = new Span<float>(stream, bytes / 4);
        if (it is { } s) s.Mix(to); else to.Clear();
    }

    static readonly List<byte[]> pinned = [];
    static Clip[] Open(string file) {
        // The file is a part of the program and stays where it is: nothing is copied.
        byte* p;
        if (typeof(Sound).Assembly.GetManifestResourceStream(file) is UnmanagedMemoryStream s) p = s.PositionPointer;
        else {
            var bytes = Art.Resource(file);
            var kept = GC.AllocateUninitializedArray<byte>(bytes.Length, pinned: true);
            bytes.CopyTo(kept, 0);
            pinned.Add(kept);
            p = (byte*)Marshal.UnsafeAddrOfPinnedArrayElement(kept, 0);
        }
        int head = *(int*)p;
        using var doc = JsonDocument.Parse(new ReadOnlySpan<byte>(p + 4, head).ToArray());
        return [.. doc.RootElement.EnumerateArray().Select(e => new Clip {
            Name = e.GetProperty("name").GetString()!, Data = p + 4 + head + e.GetProperty("at").GetInt32(), Samples = e.GetProperty("samples").GetInt32(), Channels = e.GetProperty("channels").GetInt32(), Rate = e.GetProperty("rate").GetInt32(),
            Gain = e.GetProperty("gain").GetSingle(), Slap = e.TryGetProperty("slap", out var slap) ? slap.GetDouble() : 0, Duck = e.TryGetProperty("duck", out var d) ? (d[0].GetSingle(), d[1].GetDouble()) : null,
            At = e.TryGetProperty("in", out var moods) ? moods.EnumerateObject().ToDictionary(m => m.Name, m => m.Value.GetSingle()) : [], Beats = e.TryGetProperty("beats", out var beats) ? beats.GetInt32() : 0,
        })];
    }

    // ---- QOA (sounds.mjs) -----------------------------------------------------------------------------
    const int FrameLength = 256 * 20;
    static readonly int[] steps = [.. Enumerable.Range(1, 16).SelectMany(i => { double s = Math.Round(Math.Pow(i, 2.75)); return new[] { .75, -.75, 2.5, -2.5, 4.5, -4.5, 7, -7 }.Select(v => (int)Math.Round(v * s, MidpointRounding.AwayFromZero)); })];
    static int FrameBytes(int channels) => 8 + channels * 16 + 256 * channels * 8;
    /// <summary>Unpacks one frame (at most 5120 samples of each channel); returns how many samples it has.</summary>
    static int Unpack(byte* p, int channels, short* to) {
        int length = p[4] << 8 | p[5], slices = (length + 19) / 20;
        int* h = stackalloc int[channels * 4], w = stackalloc int[channels * 4];
        p += 8;
        for (int c = 0; c < channels; c++) {
            for (int i = 0; i < 4; i++, p += 2) h[c * 4 + i] = (short)(p[0] << 8 | p[1]);
            for (int i = 0; i < 4; i++, p += 2) w[c * 4 + i] = (short)(p[0] << 8 | p[1]);
        }
        for (int s = 0; s < slices; s++) for (int c = 0; c < channels; c++, p += 8) {
            ulong bits = System.Buffers.Binary.BinaryPrimitives.ReadUInt64BigEndian(new(p, 8));
            int scale = (int)(bits >> 60) * 8, from = s * 20, n = Math.Min(20, length - from);
            int* hc = h + c * 4, wc = w + c * 4;
            for (int i = 0; i < n; i++) {
                int guess = (int)(((long)wc[0] * hc[0] + (long)wc[1] * hc[1] + (long)wc[2] * hc[2] + (long)wc[3] * hc[3]) >> 13), step = steps[scale + (int)(bits >> (57 - i * 3) & 7)];
                int got = Math.Clamp(guess + step, short.MinValue, short.MaxValue), d = step >> 4;
                to[(from + i) * channels + c] = (short)got;
                for (int k = 0; k < 4; k++) wc[k] += hc[k] < 0 ? -d : d;
                (hc[0], hc[1], hc[2], hc[3]) = (hc[1], hc[2], hc[3], got);
            }
        }
        return length;
    }
    static short[] Unpacked(Clip c) {
        if (c.Pcm is { } known) return known;
        var pcm = new short[(c.Samples + FrameLength) * c.Channels];
        fixed (short* to = pcm) for (int at = 0, f = 0; at < c.Samples; at += FrameLength, f++) Unpack(c.Data + f * FrameBytes(c.Channels), c.Channels, to + at * c.Channels);
        return c.Pcm = pcm;
    }

    // ---- to be played ---------------------------------------------------------------------------------
    public bool Knows(string name) => clips.ContainsKey(name);
    /// <summary>
    /// Plays a sound, one of its recordings if there are several. `delay`: in ms; `land`: instead of that, when a played card
    /// touches the table; `pan`: from the left (−1) to the right (1); `tag`: whose it is, to cut it short.
    /// </summary>
    public void Play(string name, double delay = 0, double volume = 1, double rate = 1, double? land = null, float pan = 0, object? tag = null) {
        bool signal = signals.Contains(name);
        if (!On || Settings.Off || Settings.Loud(signal) == 0) return;
        var all = clips[name];
        var c = all[Random.Shared.Next(all.Length)];
        double wait = land is { } l ? l / 1000 - c.Slap : delay / 1000;
        float v = c.Gain * (float)volume;
        var (sin, cos) = MathF.SinCos((pan + 1) * MathF.PI / 4);
        var one = new Voice { Clip = c, Step = rate * c.Rate / Rate, At = Math.Max(0, -wait) * c.Rate, Left = v * cos * 1.4142f, Right = v * sin * 1.4142f, Tag = tag, Signal = signal };
        Unpacked(c);
        lock (gate) {
            one.Start = clock + (long)(Math.Max(0, wait) * Rate);
            if (voices.Count < 96) voices.Add(one);
        }
    }
    /// <summary>A sound of a blow (Force.cs): some of them there are several of, one for every size or octave.</summary>
    public void Hit(Engine.Heard h, double delay = 0) => Play(clips.ContainsKey($"{h.Name}-{h.Tier}") ? $"{h.Name}-{h.Tier}" : h.Name, delay, h.Volume, h.Pitch);
    /// <summary>The music steps aside for so many seconds.</summary>
    public void Duck(float to, double seconds) {
        if (Settings.Loud(false) == 0) return; // nobody hears what it would step aside for
        lock (gate) (ducked, duckedUntil) = (Math.Min(ducked, to), Math.Max(duckedUntil, clock + (long)(seconds * Rate)));
    }
    /// <summary>What a character's move sounds like (cardsounds.ts), from now on; `x`: how far right its card lies (0 to 1).</summary>
    public void Card(Engine.Card c, float x, object? tag = null) => Play($"card/{Art.Key(c)}", pan: Math.Clamp((x - .5f) * .9f, -.45f, .45f), tag: tag);
    /// <summary>Fades out what was played with this tag: its card has been taken away. Null: everything that is still to come.</summary>
    public void Hush(object? tag) {
        lock (gate) foreach (var v in voices) if (tag is null ? v.Start > clock : v.Tag == tag) {
            // The music had stepped aside for it: it comes back.
            if (!v.Stop && v.Start <= clock && v.Clip.Duck is not null) duckedUntil = Math.Min(duckedUntil, clock + Rate / 5);
            v.Stop = true;
        }
    }

    /// <summary>Where you are in the game (fx/score.ts: moodOf).</summary>
    public string Mood = "menu";

    // ---- the mix --------------------------------------------------------------------------------------
    float master, musicGain, ducked = 1, squeeze = 1, level;
    long duckedUntil;
    bool releasing;
    readonly float[] tuneGain, tuneAim;
    readonly short[][] frames;
    readonly int[] frameAt;
    long beat;
    // A hundredth of a second is 320 samples of the music and 441 of ours, so there are 441 places between two samples. Each has
    // its own weights for the samples around it (a windowed sinc). SDL's own converter drifts by a sample now and then.
    const int Taps = 24;
    static readonly float[] weights = Weights();
    static float[] Weights() {
        var w = new float[441 * Taps];
        for (int p = 0; p < 441; p++) {
            double sum = 0;
            for (int pass = 0; pass < 2; pass++) for (int k = 0; k < Taps; k++) {
                double x = k - (Taps / 2 - 1) - p / 441.0, y = x * .97 * Math.PI, z = x / (Taps / 2) * Math.PI;
                double v = (y == 0 ? 1 : Math.Sin(y) / y) * Math.Max(0, .42 + .5 * Math.Cos(z) + .08 * Math.Cos(2 * z));
                if (pass == 0) sum += v; else w[p * Taps + k] = (float)(v / sum);
            }
        }
        return w;
    }
    readonly float[] some = new float[(Taps + 320) * 2], ready = new float[441 * 2];
    int used = 441;
    float[] bus = [];
    /// <summary>How loud the effects and the signals are, before and after the samples that are being mixed.</summary>
    readonly float[] group = [1, 1], groupWas = [1, 1];

    /// <summary>The next samples, left and right in turn.</summary>
    void Mix(Span<float> to) {
        lock (gate) {
            int n = to.Length / 2;
            if (bus.Length < to.Length) bus = new float[to.Length];
            Array.Clear(bus);
            for (int g = 0; g < 2; g++) { groupWas[g] = group[g]; group[g] += (settings.Loud(g == 1) - group[g]) * (1 - MathF.Exp(-n / (.02f * Rate))); }
            for (int i = voices.Count - 1; i >= 0; i--) if (!Add(voices[i], n)) voices.RemoveAt(i);
            float loud = settings.Off ? 0 : (float)(settings.Volume * settings.Volume), k = 1 - MathF.Exp(-1f / (.02f * Rate));
            Tunes(to, loud);
            for (int i = 0; i < n; i++) {
                master += (loud - master) * k;
                float l = bus[i * 2] * master, r = bus[i * 2 + 1] * master;
                // Many sounds at once are held together, so that they don't distort (the limiter of the web version).
                float peak = Math.Max(Math.Abs(l), Math.Abs(r));
                level += (peak - level) * (peak > level ? .0075f : .00009f);
                if ((i & 31) == 0) {
                    float over = level < .0001f ? -100 : 20 * MathF.Log10(level) + 10;
                    squeeze = over <= 0 ? 1.1f : 1.1f * MathF.Pow(10, -.85f * Math.Min(over * over / 40, Math.Max(over - 10, 0) + 10) / 20);
                }
                to[i * 2] = Soft(to[i * 2] * master + l * squeeze);
                to[i * 2 + 1] = Soft(to[i * 2 + 1] * master + r * squeeze);
            }
            clock += n;
        }
    }
    static float Soft(float v) => Math.Abs(v) < .8f ? v : MathF.Sign(v) * (.8f + .2f * MathF.Tanh((Math.Abs(v) - .8f) / .2f));

    /// <summary>Adds the next n samples of a voice; false: it is over.</summary>
    bool Add(Voice v, int n) {
        int i = (int)Math.Max(0, v.Start - clock);
        if (i >= n) return !v.Stop;
        if (v.At == 0 || v.Start >= clock) if (v.Clip.Duck is { } d) {
            ducked = Math.Min(ducked, d.To);
            duckedUntil = Math.Max(duckedUntil, clock + i + (long)(d.Seconds * Rate));
        }
        var pcm = v.Clip.Pcm!;
        int end = v.Clip.Samples - 1;
        double at = v.At, step = v.Step;
        float left = v.Left / 32768, right = v.Right / 32768, fade = v.Fade, loud = groupWas[v.Signal ? 1 : 0], more = (group[v.Signal ? 1 : 0] - loud) / n;
        loud += more * i;
        for (; i < n; i++, at += step, loud += more) {
            int a = (int)at;
            if (a >= end) return false;
            float s = pcm[a] + (pcm[a + 1] - pcm[a]) * (float)(at - a);
            if (v.Stop && (fade *= .99962f) < .001f) return false;
            s *= fade * loud;
            bus[i * 2] += s * left;
            bus[i * 2 + 1] += s * right;
        }
        (v.At, v.Fade) = (at, fade);
        return true;
    }

    /// <summary>The music, in steps of a hundredth of a second at its own 32 000 samples a second.</summary>
    void Tunes(Span<float> to, float loud) {
        if (loud == 0 && master < .0005f) { // nobody hears it, but it goes on
            beat += to.Length / 2 * 320L / 441;
            to.Clear();
            return;
        }
        for (int done = 0; done < to.Length;) {
            if (used < 441) {
                int part = Math.Min(to.Length - done, (441 - used) * 2);
                ready.AsSpan(used * 2, part).CopyTo(to[done..]);
                (done, used) = (done + part, used + part / 2);
                continue;
            }
            if (ducked < 1 && clock > duckedUntil) (ducked, releasing) = (1, true); else if (ducked < 1) releasing = false;
            float goal = settings.Music ? (float)(settings.MusicVolume * settings.MusicVolume) * ducked : 0;
            some.AsSpan(320 * 2).CopyTo(some);
            var fresh = some.AsSpan(Taps * 2);
            fresh.Clear();
            float was = musicGain;
            musicGain += (goal - musicGain) * (1 - MathF.Exp(-.01f / (ducked < 1 ? .04f : releasing ? .35f : .3f)));
            for (int s = 0; s < music.Length; s++) {
                var layer = music[s];
                float want = layer.Band == band && layer.At.TryGetValue(Mood, out float v) ? v : 0;
                // What gets louder comes with the next beat, what gets quieter takes its time.
                if (want < tuneAim[s] || beat * layer.Beats / layer.Samples != (beat + 320) * layer.Beats / layer.Samples) tuneAim[s] = want;
                float aim = tuneAim[s], g0 = tuneGain[s], g1 = g0 + (aim - g0) * (1 - MathF.Exp(-.01f / (aim > g0 ? .45f : 1.1f)));
                tuneGain[s] = g1 < .0004f && aim == 0 ? 0 : g1;
                if ((g0 < .0004f && aim == 0) || (was < .0004f && goal == 0)) continue;
                for (int i = 0; i < 320; i++) {
                    long at = (beat + i) % layer.Samples;
                    int f = (int)(at / FrameLength), q = (int)(at % FrameLength);
                    if (frameAt[s] != f) { fixed (short* p = frames[s]) Unpack(layer.Data + f * FrameBytes(layer.Channels), layer.Channels, p); frameAt[s] = f; }
                    float t = i / 320f, g = (g0 + (g1 - g0) * t) * (was + (musicGain - was) * t) / 32768;
                    fresh[i * 2] += frames[s][q * layer.Channels] * g;
                    fresh[i * 2 + 1] += frames[s][q * layer.Channels + layer.Channels - 1] * g;
                }
            }
            beat += 320;
            for (int n = 0; n < 441; n++) {
                int from = n * 320 / 441 * 2, p = n * 320 % 441 * Taps;
                float left = 0, right = 0;
                for (int k = 0; k < Taps; k++) { left += some[from + k * 2] * weights[p + k]; right += some[from + k * 2 + 1] * weights[p + k]; }
                (ready[n * 2], ready[n * 2 + 1]) = (left, right);
            }
            used = 0;
        }
    }

    // ---- for the test robot ---------------------------------------------------------------------------
    List<short>? tape;
    double owed;
    /// <summary>From now on everything is mixed without a loudspeaker, and `keep`: written down.</summary>
    public void Record(bool keep) { (tape, taped, On) = ([], keep, true); }
    bool taped;
    public void Tape(double ms) {
        if (tape is null) return;
        owed += ms * Rate / 1000;
        int n = (int)owed;
        owed -= n;
        var part = new float[n * 2];
        Mix(part);
        if (taped) foreach (float v in part) tape.Add((short)(Math.Clamp(v, -1, 1) * 32767));
    }
    public void Write(string path) {
        using var f = new BinaryWriter(File.Create(path));
        int bytes = tape!.Count * 2;
        f.Write("RIFF"u8); f.Write(36 + bytes); f.Write("WAVEfmt "u8); f.Write(16); f.Write((short)1); f.Write((short)2); f.Write(Rate); f.Write(Rate * 4); f.Write((short)4); f.Write((short)16); f.Write("data"u8); f.Write(bytes);
        f.Write(MemoryMarshal.AsBytes(CollectionsMarshal.AsSpan(tape)));
    }
}
