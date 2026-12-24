// The line to a game server (connection.ts in the web app). It runs beside the game: the screen asks once per picture
// whether something has come (Next). A lost line is opened again by itself, and the server gives the seat back.
using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Threading.Channels;

namespace JestersGambit.Engine;

/// <summary>Connecting: for the first time. Reconnecting: it was lost, or could not be opened yet.</summary>
public enum Line { Connecting, Open, Reconnecting }

public sealed class Connection : IDisposable {
    /// <summary>No server says more at once.</summary>
    const int Most = 4 << 20;
    /// <summary>Nor so much that nobody has looked at yet.</summary>
    const int Waiting = 5000;
    /// <summary>A free server that sleeps takes up to a minute to wake up.</summary>
    static readonly TimeSpan patience = TimeSpan.FromSeconds(90);
    /// <summary>The server says something every 25 seconds. After this long without a word the line is dead, even if nobody has noticed (a laptop that slept).</summary>
    readonly TimeSpan silence;
    readonly Uri address;
    readonly ConcurrentQueue<(Said What, ChannelWriter<byte[]>? Out)> said = new();
    readonly CancellationTokenSource stop = new();
    readonly Task running;
    volatile ChannelWriter<byte[]>? speaking;
    ChannelWriter<byte[]>? line;

    public string Origin { get; }
    /// <summary>As of the last thing that Next has told.</summary>
    public Line Line { get; private set; } = Line.Connecting;
    /// <summary>What leads back to your seat. It is sent whenever the line opens; whoever keeps it on the disk sets it before the first call of Next.</summary>
    public string? Token { get; set; }

    public Connection(string origin, string? token = null, TimeSpan? silence = null) {
        (Origin, Token, address, this.silence) = (origin, token, Wire.Address(origin), silence ?? TimeSpan.FromSeconds(75));
        running = Task.Run(Run);
    }

    /// <summary>How long until the next try: half a second, then longer and longer, at most five.</summary>
    public static TimeSpan Wait(int tries) => TimeSpan.FromMilliseconds(Math.Min(5000, 500 * Math.Pow(2, Math.Min(tries, 10))));

    /// <summary>The next thing the server has said, or null. Only ever from one thread.</summary>
    public Said? Next() {
        (Said What, ChannelWriter<byte[]>? Out) next;
        do if (!said.TryDequeue(out next)) return null;
        while (next.What is Said.Lost && Line == Line.Reconnecting); // another try in vain: that the line is lost has been told
        switch (next.What) {
            case Said.Opened: (line, Line) = (next.Out, Line.Open); if (Token is { } token) Send(Wire.Resume(token)); break;
            case Said.Lost: (line, Line) = (null, Line.Reconnecting); break;
            case Said.Joined j: Token = j.Token; break;
            case Said.Left: Token = null; break;
        }
        return next.What;
    }
    /// <summary>False: there is no line now, and nothing is kept for later.</summary>
    public bool Send(byte[] message) => line?.TryWrite(message) ?? false;

    /// <summary>Hangs up. What has been said still goes out first (that you leave).</summary>
    public void Dispose() { stop.Cancel(); speaking?.TryComplete(); }
    /// <summary>Hangs up and waits for it, but not long: the program ends.</summary>
    public void Finish() { Dispose(); running.Wait(1500); }

    async Task Run() {
        for (int tries = 0; !stop.IsCancellationRequested; tries++) {
            using var socket = new ClientWebSocket();
            var words = Channel.CreateUnbounded<byte[]>();
            try {
                using (var enough = CancellationTokenSource.CreateLinkedTokenSource(stop.Token)) {
                    enough.CancelAfter(patience);
                    await socket.ConnectAsync(address, enough.Token);
                }
                tries = -1;
                speaking = words.Writer;
                if (stop.IsCancellationRequested) words.Writer.TryComplete(); // hung up just now
                said.Enqueue((new Said.Opened(), words.Writer));
                using var over = new CancellationTokenSource();
                var talking = Talk(socket, words.Reader, over.Token);
                await Task.WhenAny(Listen(socket, words.Writer, over.Token), talking);
                if (stop.IsCancellationRequested) await Task.WhenAny(talking, Task.Delay(1000));
                over.Cancel();
            } catch (Exception) { } // whatever it was, there is no line; the next try will show
            words.Writer.TryComplete();
            socket.Abort();
            if (stop.IsCancellationRequested) return;
            said.Enqueue((new Said.Lost(), null));
            try { await Task.Delay(Wait(tries < 0 ? 0 : tries), stop.Token); } catch (OperationCanceledException) { return; }
        }
    }
    /// <summary>Ends when the line does.</summary>
    async Task Listen(ClientWebSocket socket, ChannelWriter<byte[]> words, CancellationToken over) {
        var part = new byte[16 << 10];
        using var whole = new MemoryStream();
        try {
            while (true) {
                whole.SetLength(0);
                ValueWebSocketReceiveResult r;
                do {
                    using var quiet = CancellationTokenSource.CreateLinkedTokenSource(over);
                    quiet.CancelAfter(silence);
                    r = await socket.ReceiveAsync(part.AsMemory(), quiet.Token);
                    if (r.MessageType == WebSocketMessageType.Close || whole.Length + r.Count > Most) return;
                    whole.Write(part, 0, r.Count);
                } while (!r.EndOfMessage);
                Said? what;
                try { what = Wire.Read(whole.GetBuffer().AsMemory(0, (int)whole.Length)); } catch (FormatException e) { what = new Said.Unreadable(e.Message); }
                // At once, also while the window is minimised: some servers go to sleep when nobody says anything.
                if (said.Count > Waiting) return;
                if (what is Said.Ping) words.TryWrite(Wire.Pong()); else if (what is not null) said.Enqueue((what, null));
            }
        } catch (Exception e) when (e is WebSocketException or OperationCanceledException or IOException or InvalidOperationException) { }
    }
    /// <summary>Ends when there is nothing more to say, with a goodbye.</summary>
    static async Task Talk(ClientWebSocket socket, ChannelReader<byte[]> words, CancellationToken over) {
        try {
            await foreach (var message in words.ReadAllAsync(over)) await socket.SendAsync(message, WebSocketMessageType.Text, true, over);
            await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, over);
        } catch (Exception e) when (e is WebSocketException or OperationCanceledException or IOException or InvalidOperationException) { }
    }
}
