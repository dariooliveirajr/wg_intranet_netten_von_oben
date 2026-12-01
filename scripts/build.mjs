// Build: bündelt web/src/main.jsx nach web/dist (esbuild), siehe ADR 0003.
import { build, context } from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const wurzel = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(wurzel, 'web/src');
const pub = join(wurzel, 'web/public');
const dist = join(wurzel, 'web/dist');
const watch = process.argv.includes('--watch');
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
<meta name="description" content="Das Intranet der WG „Die Netten von Oben“: Blog, Apps und Neuigkeiten.">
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
  define: { 'process.env.NODE_ENV': '"production"' },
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
