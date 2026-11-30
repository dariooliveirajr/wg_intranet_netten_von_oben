// Bündelt eine .jsx-Datei mit esbuild für Node (damit Tests ohne DOM-Bibliothek JSX laden können).
import { build } from 'esbuild';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function laden(datei) {
  const dir = await mkdtemp(join(tmpdir(), 'wg-test-'));
  const out = join(dir, 'modul.mjs');
  await build({
    entryPoints: [datei], outfile: out, bundle: true, format: 'esm', platform: 'node', jsx: 'automatic',
    logLevel: 'silent', external: [],
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  });
  return import(pathToFileURL(out).href);
}
