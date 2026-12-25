namespace JestersGambit.Engine;

/// <summary>Where chance comes from: a number from 0 up to, but not including, 1.</summary>
public delegate double Chance();

/// <summary>mulberry32, bit for bit the generator of the web version (rng.ts), so that a seed deals the same cards.</summary>
public sealed class Rng(uint seed) {
    uint a = seed;
    public double Next() {
        unchecked {
            a += 0x6d2b79f5;
            uint t = a;
            t = (t ^ (t >> 15)) * (t | 1);
            t ^= t + (t ^ (t >> 7)) * (t | 61);
            return (t ^ (t >> 14)) / 4294967296.0;
        }
    }
    /// <summary>A seed of its own for a round, or for another stream of the same game.</summary>
    public static uint Mix(uint seed, uint round) {
        unchecked {
            uint h = seed ^ (round + 1) * 0x9e3779b1;
            h = (h ^ (h >> 16)) * 0x85ebca6b;
            h = (h ^ (h >> 13)) * 0xc2b2ae35;
            return h ^ (h >> 16);
        }
    }
    public void Shuffle<T>(IList<T> items) {
        for (int i = items.Count - 1; i > 0; i--) {
            int j = (int)Math.Floor(Next() * (i + 1));
            (items[i], items[j]) = (items[j], items[i]);
        }
    }
}
