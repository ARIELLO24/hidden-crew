import { loadConfig } from './config.js';
import { createApp } from './app.js';

const cfg = loadConfig();
const app = createApp(cfg);
await app.listen();

const shutdown = (signal: string) => {
  console.log(JSON.stringify({ t: new Date().toISOString(), lvl: 'info', event: 'server.shutdown', signal }));
  void app.close().then(() => process.exit(0));
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
