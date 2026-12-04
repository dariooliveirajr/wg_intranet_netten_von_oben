import { createApp } from './app.js';

const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '0.0.0.0';
const dataDir = process.env.DATA_DIR || './data';

const zahl = (name) => (process.env[name] !== undefined && process.env[name] !== '' ? Number(process.env[name]) : undefined);
const uploadMb = zahl('WG_UPLOAD_MAX_MB');
const server = createApp({
  dataDir,
  postsMaxPerHour: zahl('WG_POSTS_PRO_STUNDE'),
  uploadsMaxPerHour: zahl('WG_UPLOADS_PRO_STUNDE'),
  votesMaxPerHour: zahl('WG_STIMMEN_PRO_STUNDE'),
  uploadDirMaxBytes: uploadMb === undefined ? undefined : uploadMb * 1024 * 1024,
});
server.listen(port, host, () => {
  console.log(process.env.WG_ADMIN_PASSWORD ? 'Moderation ist aktiv (WG_ADMIN_PASSWORD gesetzt).' : 'Moderation ist aus (WG_ADMIN_PASSWORD nicht gesetzt).');
  console.log(`WG-Intranet läuft auf http://${host}:${port} (Daten: ${dataDir})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
