// The few functions of SDL2 and SDL2_ttf the game needs: a window, textures, triangles, text, mouse, keyboard and controller.
using System.Runtime.InteropServices;

namespace JestersGambit.Desktop;

[StructLayout(LayoutKind.Sequential)] public struct Rect(int x, int y, int w, int h) { public int X = x, Y = y, W = w, H = h; }
[StructLayout(LayoutKind.Sequential)] public struct RectF(float x, float y, float w, float h) { public float X = x, Y = y, W = w, H = h; }
[StructLayout(LayoutKind.Sequential)] public struct Color(byte r, byte g, byte b, byte a = 255) {
    public byte R = r, G = g, B = b, A = a;
    public static implicit operator Color(string hex) => Hex(hex);
    /// <summary>The same colour, `a` (0 to 1) as strong.</summary>
    public readonly Color At(double a) => new(R, G, B, (byte)Math.Clamp(A * a, 0, 255));
    public static Color Hex(string h, byte a = 255) => new(Convert.ToByte(h.Substring(1, 2), 16), Convert.ToByte(h.Substring(3, 2), 16), Convert.ToByte(h.Substring(5, 2), 16), a);
    /// <summary>This colour with a share t of the other, as mix() in Pixel.tsx.</summary>
    public readonly Color Mix(Color o, double t) => new(M(R, o.R, t), M(G, o.G, t), M(B, o.B, t), A);
    static byte M(byte a, byte b, double t) => (byte)Math.Round(a + (b - a) * t);
}
[StructLayout(LayoutKind.Sequential)] public struct Vertex { public float X, Y; public Color C; public float U, V; }

public static unsafe partial class Sdl {
    const string L = "SDL2", T = "SDL2_ttf";
    static Sdl() => NativeLibrary.SetDllImportResolver(typeof(Sdl).Assembly, (name, asm, path) => {
        if (name is not (L or T)) return 0; // Windows' own (user32): found the usual way
        string[] tries = name == L ? ["SDL2", "libSDL2-2.0.so.0"] : ["SDL2_ttf", "libSDL2_ttf-2.0.so.0"];
        foreach (var t in tries) if (NativeLibrary.TryLoad(t, asm, path, out var h)) return h;
        return 0;
    });
    /// <summary>Has somebody switched animations off in Windows (Settings > Accessibility > Visual effects)?</summary>
    public static bool LessMotion() {
        int on = 1;
        return OperatingSystem.IsWindows() && SystemParametersInfoW(0x1042, 0, &on, 0) != 0 && on == 0;
    }
    [DllImport("user32")] static extern int SystemParametersInfoW(uint what, uint n, int* value, uint how);
    [DllImport(L)] public static extern int SDL_Init(uint flags);
    [DllImport(L)] public static extern void SDL_Quit();
    // Controllers (Controller.cs): looked for only when they are called, so an SDL2 without them does no harm.
    [DllImport(L)] public static extern int SDL_InitSubSystem(uint flags);
    [DllImport(L)] public static extern nint SDL_GameControllerOpen(int index);
    [DllImport(L)] public static extern nint SDL_GameControllerFromInstanceID(int id);
    [DllImport(L)] public static extern void SDL_GameControllerClose(nint controller);
    [DllImport(L)] public static extern int SDL_PushEvent(byte* e);
    [DllImport(L)] public static extern int SDL_SetHint([MarshalAs(UnmanagedType.LPUTF8Str)] string name, [MarshalAs(UnmanagedType.LPUTF8Str)] string value);
    [DllImport(L)] public static extern nint SDL_CreateWindow([MarshalAs(UnmanagedType.LPUTF8Str)] string title, int x, int y, int w, int h, uint flags);
    [DllImport(L)] public static extern void SDL_SetWindowMinimumSize(nint win, int w, int h);
    [DllImport(L)] public static extern int SDL_GetDisplayUsableBounds(int display, Rect* area);
    // For the Settings; the last two are younger than the rest of SDL2 and may be missing.
    [DllImport(L)] public static extern int SDL_GetNumVideoDisplays();
    [DllImport(L)] public static extern int SDL_GetWindowDisplayIndex(nint win);
    [DllImport(L)] public static extern nint SDL_GetDisplayName(int display);
    [DllImport(L)] public static extern int SDL_GetDisplayBounds(int display, Rect* area);
    /// <summary>Format, width, height, pictures per second, and a pointer.</summary>
    [DllImport(L)] public static extern int SDL_GetCurrentDisplayMode(int display, int* mode);
    [DllImport(L)] public static extern void SDL_SetWindowBordered(nint win, int on);
    [DllImport(L)] public static extern void SDL_SetWindowPosition(nint win, int x, int y);
    [DllImport(L)] public static extern void SDL_RestoreWindow(nint win);
    [DllImport(L)] public static extern int SDL_RenderSetVSync(nint r, int on);
    [DllImport(L)] public static extern int SDL_OpenURL([MarshalAs(UnmanagedType.LPUTF8Str)] string url);
    [DllImport(L)] public static extern void SDL_SetWindowSize(nint win, int w, int h);
    [DllImport(L)] public static extern void SDL_GetWindowSize(nint win, int* w, int* h);
    [DllImport(L)] public static extern void SDL_SetWindowIcon(nint win, nint surface);
    [DllImport(L)] public static extern nint SDL_CreateRGBSurfaceWithFormatFrom(void* px, int w, int h, int depth, int pitch, uint format);
    [DllImport(L)] public static extern int SDL_GetRendererOutputSize(nint r, int* w, int* h);
    [DllImport(L)] public static extern nint SDL_CreateSystemCursor(int id);
    [DllImport(L)] public static extern void SDL_SetCursor(nint cursor);
    [DllImport(L)] public static extern int SDL_SetClipboardText([MarshalAs(UnmanagedType.LPUTF8Str)] string text);
    [DllImport(L)] public static extern void SDL_SetWindowTitle(nint win, [MarshalAs(UnmanagedType.LPUTF8Str)] string title);
    [DllImport(L)] public static extern uint SDL_GetWindowFlags(nint win);
    [DllImport(L)] public static extern int SDL_FlashWindow(nint win, int how);
    [DllImport(L)] public static extern nint SDL_GetClipboardText();
    [DllImport(L)] public static extern void SDL_free(nint p);
    [DllImport(L)] public static extern void SDL_StartTextInput();
    [DllImport(L)] public static extern void SDL_StopTextInput();
    [DllImport(L)] public static extern void SDL_DestroyTexture(nint t);
    [DllImport(L)] public static extern int SDL_ShowSimpleMessageBox(uint flags, [MarshalAs(UnmanagedType.LPUTF8Str)] string title, [MarshalAs(UnmanagedType.LPUTF8Str)] string text, nint win);
    [DllImport(L)] public static extern int SDL_SetWindowFullscreen(nint win, uint flags);
    [DllImport(L)] public static extern nint SDL_CreateRenderer(nint win, int index, uint flags);
    [DllImport(L)] public static extern int SDL_GetRendererInfo(nint r, void* info);
    [DllImport(L)] public static extern nint SDL_CreateTexture(nint r, uint format, int access, int w, int h);
    [DllImport(L)] public static extern int SDL_UpdateTexture(nint t, Rect* rect, void* pixels, int pitch);
    [DllImport(L)] public static extern int SDL_SetTextureBlendMode(nint t, int mode);
    [DllImport(L)] public static extern int SDL_SetTextureScaleMode(nint t, int mode);
    [DllImport(L)] public static extern int SDL_GetTextureScaleMode(nint t, int* mode);
    [DllImport(L)] public static extern int SDL_RenderFlush(nint r);
    [DllImport(L)] public static extern int SDL_SetTextureAlphaMod(nint t, byte a);
    [DllImport(L)] public static extern int SDL_SetTextureColorMod(nint t, byte r, byte g, byte b);
    [DllImport(L)] public static extern int SDL_SetRenderTarget(nint r, nint t);
    [DllImport(L)] public static extern int SDL_SetRenderDrawBlendMode(nint r, int mode);
    [DllImport(L)] public static extern int SDL_SetRenderDrawColor(nint r, byte cr, byte cg, byte cb, byte ca);
    [DllImport(L)] public static extern int SDL_RenderClear(nint r);
    [DllImport(L)] public static extern int SDL_RenderFillRectF(nint r, RectF* rect);
    [DllImport(L)] public static extern int SDL_RenderCopyF(nint r, nint t, Rect* src, RectF* dst);
    [DllImport(L)] public static extern int SDL_RenderCopyExF(nint r, nint t, Rect* src, RectF* dst, double angle, void* centre, int flip);
    [DllImport(L)] public static extern int SDL_RenderGeometry(nint r, nint t, Vertex* v, int n, int* idx, int ni);
    [DllImport(L)] public static extern int SDL_RenderSetClipRect(nint r, Rect* rect);
    [DllImport(L)] public static extern void SDL_RenderPresent(nint r);
    [DllImport(L)] public static extern int SDL_RenderReadPixels(nint r, Rect* rect, uint format, void* px, int pitch);
    [DllImport(L)] public static extern int SDL_PollEvent(byte* e);
    [DllImport(L)] public static extern nint SDL_RWFromConstMem(void* mem, int size);
    [DllImport(L)] public static extern nint SDL_CreateTextureFromSurface(nint r, nint s);
    [DllImport(L)] public static extern int SDL_QueryTexture(nint t, uint* f, int* a, int* w, int* h);
    [DllImport(L)] public static extern void SDL_FreeSurface(nint s);
    [DllImport(L)] public static extern nint SDL_GetError();
    [DllImport(T)] public static extern int TTF_Init();
    [DllImport(T)] public static extern nint TTF_OpenFontRW(nint rw, int free, int size);
    [DllImport(T)] public static extern nint TTF_RenderUTF8_Blended(nint font, [MarshalAs(UnmanagedType.LPUTF8Str)] string text, Color c);
    [DllImport(T)] public static extern int TTF_SizeUTF8(nint font, [MarshalAs(UnmanagedType.LPUTF8Str)] string text, int* w, int* h);
    [DllImport(T)] public static extern int TTF_GlyphIsProvided32(nint font, uint ch);
    [DllImport(T)] public static extern int TTF_FontAscent(nint font);
    [DllImport(T)] public static extern void TTF_SetFontHinting(nint font, int hinting);

    public const uint Rgba = 376840196; // SDL_PIXELFORMAT_ABGR8888: bytes R, G, B, A
}
