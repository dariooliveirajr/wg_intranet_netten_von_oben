import { createApp } from './app.js';

const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '0.0.0.0';
const dataDir = process.env.DATA_DIR || './data';

const server = createApp({ dataDir });
server.listen(port, host, () => {
  console.log(`WG-Intranet läuft auf http://${host}:${port} (Daten: ${dataDir})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
