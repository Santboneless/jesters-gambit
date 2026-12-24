// A table on this computer: the same game server as online, inside the program. Friends on the same Wi-Fi join with a link,
// in their browser or in their own copy of the program.
import { join } from 'node:path';
import { startServer } from '../../apps/server/src/server.ts';
import type { GameServer } from '../../apps/server/src/server.ts';
import { addresses } from './addresses.ts';

/** The usual port, so that a link stays the same from one evening to the next. If it is taken: any free one. */
const PORT = 3001;
export type OwnTable = { origin: string; links: string[] };

export class Table {
  private server: GameServer | null = null;
  private opening: Promise<GameServer> | null = null;
  private readonly webDist: string;
  private readonly dataDir: string;
  private readonly log: (m: string) => void;

  constructor(webDist: string, dataDir: string, log: (m: string) => void) {
    this.webDist = webDist;
    this.dataDir = dataDir;
    this.log = log;
  }

  async open(): Promise<OwnTable> {
    this.opening ??= this.start();
    try {
      this.server = await this.opening;
    } finally {
      this.opening = null;
    }
    const { port } = this.server;
    return { origin: `http://127.0.0.1:${port}`, links: addresses().map((a) => `http://${a}:${port}`) };
  }

  private async start(): Promise<GameServer> {
    if (this.server) return this.server;
    const options = { host: '0.0.0.0', webDist: this.webDist, roomsFile: join(this.dataDir, 'rooms.json'), metricsFile: null, log: this.log };
    return startServer({ ...options, port: PORT }).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e;
      this.log(`port ${PORT} is taken, using another one`);
      return startServer({ ...options, port: 0 });
    });
  }

  async close(): Promise<void> {
    const s = this.server;
    this.server = null;
    await s?.close();
  }
}
