// Standalone multiplayer server: serves public/ and the WebSocket endpoint on one port.
//   npm run mp            -> http://localhost:8090
//   PORT=8123 npm run mp  -> another port
import { createMpServer } from './app.js';
import { MP } from '../shared/config.js';

const port = +(process.env.PORT || 8090), host = process.env.HOST || '0.0.0.0';
const server = createMpServer();
try {
  await server.listen(port, host);
  console.log(`Saintgits FPS multiplayer on http://localhost:${port} (ws ${MP.PATH}, health ${MP.HEALTH_PATH})`);
} catch (e) {
  console.error(`Could not listen on ${host}:${port}: ${e.code || e.message}`);
  process.exit(1);
}
const stop = async () => { try { await server.close(); } catch { } process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
