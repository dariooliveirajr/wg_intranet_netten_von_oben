// Build: bündelt web/src/main.jsx nach web/dist (esbuild), siehe ADR 0003.
// Nur-Lese-Ansicht (ADR 0012): --readonly --snapshot <Ordner aus server/export.js> baut nach web/dist-readonly,
// legt die exportierten Daten dazu und schreibt _headers und die Passwortsperre (_worker.js) für Cloudflare Pages.
import { build, context } from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const wurzel = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(wurzel, 'web/src');
const pub = join(wurzel, 'web/public');
const watch = process.argv.includes('--watch');
const nurLesen = process.argv.includes('--readonly');
const snapshotArg = process.argv.indexOf('--snapshot');
const snapshot = snapshotArg > -1 ? process.argv[snapshotArg + 1] : null;
if (nurLesen && !snapshot) { console.error('--readonly braucht --snapshot <Ordner> (siehe server/export.js).'); process.exit(2); }
const dist = join(wurzel, nurLesen ? 'web/dist-readonly' : 'web/dist');
const CSS = ['tokens', 'base', 'components', 'seiten'];
// Cache-Busting: app.css und app.js werden eine Stunde gecacht (server/static.js). Jeder Build
// verlinkt sie mit einer neuen ?v=…, die HTML-Seiten selbst werden nie gecacht. So sehen alle
// Geräte nach einem Deployment sofort die neue Version.
const VERSION = Date.now().toString(36);

const indexHtml = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#6E1219">
<title>Die Netten von Oben</title>
<meta name="description" content="Das Intranet der WG „Die Netten von Oben“: Blog, Apps und Neuigkeiten.">${nurLesen ? '\n<meta name="robots" content="noindex, nofollow">' : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/app.css?v=${VERSION}">
</head>
<body>
<a class="skip-link" href="#inhalt">Zum Inhalt springen</a>
<div id="root"></div>
<noscript><p style="padding:1rem">Für das Intranet brauchst Du JavaScript.</p></noscript>
<script src="/app.js?v=${VERSION}" defer></script>
</body>
</html>
`;

async function css() {
  let teile = [];
  for (const name of CSS) {
    try { teile.push(`/* ${name}.css */\n` + await readFile(join(src, 'styles', `${name}.css`), 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  const text = teile.join('\n');
  await writeFile(join(dist, 'app.css'), text);
  const min = await (await import('esbuild')).transform(text, { loader: 'css', minify: true });
  await writeFile(join(dist, 'app.css'), min.code);
}

async function statisch() {
  for (const eintrag of await readdir(pub)) {
    await cp(join(pub, eintrag), join(dist, eintrag), { recursive: true });
  }
  // Styleguide: CSS-Pfade auf das gebündelte app.css umstellen
  const sg = join(dist, 'styleguide.html');
  try {
    let html = await readFile(sg, 'utf8');
    html = html.replace(/<link rel="stylesheet" href="\.\.\/src\/styles\/tokens\.css">\s*<link rel="stylesheet" href="\.\.\/src\/styles\/base\.css">\s*<link rel="stylesheet" href="\.\.\/src\/styles\/components\.css">/, `<link rel="stylesheet" href="app.css?v=${VERSION}">`);
    await writeFile(sg, html);
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  await writeFile(join(dist, 'index.html'), indexHtml);
  if (nurLesen) await nurLeseDateien();
}

// Gleiche Sicherheits-Header wie der Server (server/app.js), dazu: nicht indexieren. Daten nie lange cachen.
const HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'
  X-Robots-Tag: noindex, nofollow
/daten/*
  Cache-Control: no-cache
`;

async function nurLeseDateien() {
  const quelle = resolve(snapshot);
  for (const teil of ['daten', 'uploads']) {
    try { await cp(join(quelle, teil), join(dist, teil), { recursive: true }); }
    catch (e) { throw new Error(`Schnappschuss unvollständig, ${teil}/ fehlt in ${quelle}: ${e.message}`); }
  }
  await writeFile(join(dist, '_headers'), HEADERS);
  await writeFile(join(dist, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  // Passwortsperre: Cloudflare Pages führt _worker.js vor jeder Anfrage aus (deploy/cloudflare/lesesperre.js).
  await build({ entryPoints: [join(wurzel, 'deploy/cloudflare/worker.js')], outfile: join(dist, '_worker.js'), bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning' });
}

const optionen = {
  entryPoints: [join(src, 'main.jsx')],
  outfile: join(dist, 'app.js'),
  bundle: true,
  minify: true,
  sourcemap: true,
  jsx: 'automatic',
  format: 'iife',
  target: ['es2020'],
  loader: { '.svg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"', __WG_READONLY__: nurLesen ? 'true' : 'false' },
  logLevel: 'info',
};

async function alles() { await css(); await statisch(); }

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await alles();
if (watch) {
  const ctx = await context(optionen);
  await ctx.watch();
  const { watch: fsWatch } = await import('node:fs');
  let t;
  for (const ordner of [join(src, 'styles'), pub]) {
    fsWatch(ordner, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => alles().catch(console.error), 100); });
  }
  console.log('Beobachte web/src und web/public …');
} else {
  await build(optionen);
}
