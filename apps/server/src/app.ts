import { createServer, type Server as HttpServer } from 'node:http';
import type { Server as IoServer } from 'socket.io';
import station from '@hidden-crew/content/maps/station.json' with { type: 'json' };
import { GAME_CONFIG, compileMap } from '@hidden-crew/shared';
import type { ServerConfig } from './config.js';
import { createLogger, type Logger } from './logger.js';
import { attachSocketServer, SocketDirectory } from './network/socketServer.js';
import { RoomManager } from './rooms/RoomManager.js';
import { startTickLoop } from './simulation/tickLoop.js';

export interface App {
  http: HttpServer;
  io: IoServer;
  manager: RoomManager;
  listen(): Promise<number>;
  close(): Promise<void>;
}

/** Monta servidor HTTP (health check) + Socket.IO + salas + laço de simulação. Usado por index.ts e pelos testes. */
export function createApp(cfg: ServerConfig, log: Logger = createLogger(cfg.logLevel)): App {
  const map = compileMap(station);
  const started = Date.now();
  const directory = new SocketDirectory();
  const manager = new RoomManager(cfg, map, directory.transportFor, Date.now, log);

  const http = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ status: 'ok', uptimeS: Math.round((Date.now() - started) / 1000), ...manager.stats() }));
      return;
    }
    // O Socket.IO trata /socket.io/ antes deste handler; o resto não existe.
    if (!req.url?.startsWith('/socket.io/')) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    }
  });

  const io = attachSocketServer(http, cfg, manager, directory, log);
  let stopLoop: (() => void) | null = null;

  return {
    http,
    io,
    manager,
    listen: () =>
      new Promise((resolve, reject) => {
        http.once('error', reject);
        http.listen(cfg.port, cfg.host, () => {
          stopLoop = startTickLoop({ hz: GAME_CONFIG.tickRate, tick: () => manager.tickAll() });
          const addr = http.address();
          const port = typeof addr === 'object' && addr ? addr.port : cfg.port;
          log.info('server.listen', { host: cfg.host, port, origins: cfg.allowedOrigins.length });
          resolve(port);
        });
      }),
    close: () =>
      new Promise((resolve) => {
        stopLoop?.();
        io.close(() => resolve());
      }),
  };
}
