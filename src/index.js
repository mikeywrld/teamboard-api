import http from 'node:http';
import { createApp } from './app.js';
import { attachSocketServer } from './services/socket.js';

if (process.env.NODE_ENV === 'production' && !process.env.CLIENT_URL) {
  throw new Error('CLIENT_URL is required in production');
}

const port = Number(process.env.PORT || 3000);
const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
const app = createApp({
  clientUrl,
  seedDemo: process.env.NODE_ENV !== 'test'
});

const server = http.createServer(app);
const io = attachSocketServer(server, {
  clientUrl,
  getModels: app.get('getModels')
});
app.get('setIo')(io);

const ensureInitialized = app.get('ensureInitialized');
await ensureInitialized();

server.listen(port, '0.0.0.0', () => {
  console.log(`TeamBoard API (MongoDB + Socket.IO) listening on port ${port}`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(async () => {
      await app.get('closeDatabase')();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
}
