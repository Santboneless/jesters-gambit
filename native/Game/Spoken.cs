// Somebody at the table speaks (spoken.tsx, D-102): the letters come one after the other, as if they were being said. Every
// line is where it will be from the start, so nothing jumps.
namespace JestersGambit.Desktop;

public static class Spoken {
    /// <summary>Milliseconds for a letter, and the breath after a sentence or a comma, where a word ends.</summary>
    const double Letter = 26;
    static double Breath(char c) => c switch { '.' or '!' or '?' or '…' => 230, ':' => 150, ',' or ';' => 90, _ => 0 };

    /// <summary>How many letters have been said after so many ms.</summary>
    public static int Said(string text, double since) {
        double at = 0;
        for (int i = 0; i < text.Length; i++) {
            if (at > since) return i;
            at += Letter + (i + 1 == text.Length || text[i + 1] == ' ' ? Breath(text[i]) : 0);
        }
        return text.Length;
    }
    /// <summary>The text as far as it has been said; (x, y) is its upper left corner.</summary>
    public static void Speak(this Draw d, string text, float x, float y, float w, float size, float line, double since, Color? ink = null) {
        int left = d.Calm ? text.Length : Said(text, since);
        foreach (var part in d.Lines(text, size, w)) {
            if (left <= 0) return;
            float mid = y + size * line / 2;
            // The letters lie as they will in the whole line: it is only covered from here on.
            if (left < part.Length) d.Clip(new(x - 2, y - size / 2, d.Width(part[..left], size) + 2, size * (line + 1)));
            d.Text(part, x, mid, size, ink ?? Draw.Ink);
            if (left < part.Length) d.Unclip();
            left -= part.Length + 1;
            y += size * line;
        }
    }
}
