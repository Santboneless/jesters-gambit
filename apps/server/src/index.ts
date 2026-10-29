// Multiplayer server — skeleton only (M2 starts here).
// Next work packages:
//   N01  room event protocol + authoritative state (GameState lives here, never on clients)
//   N02  room codes, invite link, join/leave
//   N03  reconnect via sessionToken, duplicate actionId rejection, disconnect grace period
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@wizard/shared-types';

const PORT = Number(process.env.PORT ?? 3001);
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:5173';

const http = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  res.writeHead(404).end();
});

const io = new Server<ClientToServerEvents, ServerToClientEvents>(http, {
  cors: { origin: WEB_ORIGIN },
});

io.on('connection', (socket) => {
  console.log(`[socket] connected ${socket.id}`);
  socket.on('room:create', (_payload, ack) => ack({ ok: false, message: 'not implemented yet (N01/N02)' }));
  socket.on('room:join', (_payload, ack) => ack({ ok: false, message: 'not implemented yet (N02)' }));
  socket.on('disconnect', (reason) => console.log(`[socket] ${socket.id} disconnected: ${reason}`));
});

http.listen(PORT, () => console.log(`server listening on http://localhost:${PORT}`));
