// Many small pictures (words, the parts of characters) on a few big textures. A texture of its own takes a graphics card at
// least 64 KB however small it is, and a game writes thousands of different words.
namespace JestersGambit.Desktop;
using static Sdl;

/// <summary>A picture on a page of an atlas, in pixels of the page.</summary>
public sealed class Stamp { public nint Page; public int X, Y, W, H; }

public sealed unsafe class Atlas(nint r, uint format, bool smooth, int most) {
    public const int Size = 1024;
    readonly List<nint> pages = [];
    int x, y, tall;
    /// <summary>All pages are full: what is on them must be forgotten (Clear), and is painted again when it is needed.</summary>
    public bool Full { get; private set; }

    public Stamp Add(void* px, int pitch, int w, int h) {
        const int gap = 2; // so that no picture shows a line of its neighbour
        if (x + w + gap > Size) (x, y, tall) = (0, y + tall, 0);
        if (pages.Count == 0 || y + h + gap > Size) {
            if (pages.Count >= most) Full = true;
            var t = SDL_CreateTexture(r, format, 0, Size, Size);
            SDL_SetTextureBlendMode(t, 1);
            SDL_SetTextureScaleMode(t, smooth ? 1 : 0);
            fixed (int* nothing = new int[Size * Size]) SDL_UpdateTexture(t, null, nothing, Size * 4);
            pages.Add(t);
            (x, y, tall) = (0, 0, 0);
        }
        var s = new Stamp { Page = pages[^1], X = x, Y = y, W = w, H = h };
        var at = new Rect(x, y, w, h);
        SDL_UpdateTexture(s.Page, &at, px, pitch);
        x += w + gap;
        tall = Math.Max(tall, h + gap);
        return s;
    }
    public void Clear(bool lost = false) {
        if (!lost) foreach (var p in pages) SDL_DestroyTexture(p);
        pages.Clear();
        (x, y, tall, Full) = (0, 0, 0, false);
    }
}
