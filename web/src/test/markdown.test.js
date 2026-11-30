import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { laden } from './helfer.js';
import { parseMarkdown, parseInline, sichereUrl } from '../lib/markdown.js';

const pfad = (p) => fileURLToPath(new URL(p, import.meta.url));
const { renderToStaticMarkup, Markdown } = await laden(pfad('./render-eintrag.jsx'));
const html = (md, o) => renderToStaticMarkup(Markdown ? Markdown({ text: md, ...o }) : '');

test('Überschriften werden um eine Stufe versetzt', () => {
  assert.equal(html('# Titel'), '<h2>Titel</h2>');
  assert.equal(html('### Drei'), '<h4>Drei</h4>');
  assert.equal(html('###### Sechs'), '<h6>Sechs</h6>');
  assert.equal(html('# Titel', { ueberschriftVersatz: 0 }), '<h1>Titel</h1>');
});

test('Absätze, fett und kursiv', () => {
  assert.equal(html('Hallo **Welt** und *Du*.\n\nZweiter _Absatz_'), '<p>Hallo <strong>Welt</strong> und <em>Du</em>.</p><p>Zweiter <em>Absatz</em></p>');
  assert.equal(html('snake_case_name bleibt'), '<p>snake_case_name bleibt</p>');
  assert.equal(html('2 * 3 * 4'), '<p>2 * 3 * 4</p>');
});

test('Listen, auch verschachtelt und nummeriert', () => {
  assert.equal(html('- eins\n- zwei\n- drei'), '<ul><li>eins</li><li>zwei</li><li>drei</li></ul>');
  assert.equal(html('1. a\n2. b'), '<ol><li>a</li><li>b</li></ol>');
  assert.equal(html('- a\n  - b\n- c'), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
  assert.equal(html('3. x\n4. y'), '<ol start="3"><li>x</li><li>y</li></ol>');
});

test('Zitat, Code, Trenner', () => {
  assert.equal(html('> Zitat'), '<blockquote><p>Zitat</p></blockquote>');
  assert.equal(html('`a<b>`'), '<p><code>a&lt;b&gt;</code></p>');
  assert.equal(html('```js\nlet a = "<x>";\n```'), '<pre><code data-sprache="js">let a = &quot;&lt;x&gt;&quot;;</code></pre>');
  assert.equal(html('oben\n\n---\n\nunten'), '<p>oben</p><hr/><p>unten</p>');
});

test('Links: erlaubte Protokolle und interne Pfade', () => {
  assert.match(html('[WG](https://example.org)'), /<a href="https:\/\/example.org" target="_blank" rel="noopener noreferrer">WG<\/a>/);
  assert.match(html('[Mail](mailto:a@b.de)'), /href="mailto:a@b.de"/);
  assert.match(html('[Blog](/blog/x)'), /<a href="\/blog\/x">Blog<\/a>/);
});

test('XSS: rohes HTML wird Text', () => {
  const h = html('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>');
  assert.ok(!h.includes('<script'));
  assert.ok(!h.includes('<img'));
  assert.match(h, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('XSS: gefährliche Link-Protokolle werden entfernt', () => {
  for (const url of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x', '//evil.example', '\\\\evil', 'jav&#x61;script:alert(1)']) {
    const h = html(`[klick](${url})`);
    assert.ok(!/<a /.test(h), `Link nicht entfernt: ${JSON.stringify(url)} -> ${h}`);
    assert.ok(!/href=/.test(h));
    assert.match(h, /klick/);
  }
});

test('XSS: Bilder nur mit http(s) oder relativem Pfad, onerror im Alt-Text bleibt Text', () => {
  assert.match(html('![Katze](/uploads/abc.png)'), /<img src="\/uploads\/abc.png" alt="Katze" loading="lazy"\/>/);
  assert.ok(!/<img/.test(html('![x](javascript:alert(1))')));
  assert.ok(!/<img/.test(html('![x](data:image/svg+xml,<svg onload=alert(1)>)')));
  const h = html('![" onerror="alert(1)](/uploads/a.png)');
  assert.ok(!/ onerror=/.test(h.replace(/alt="[^"]*"/, '')), h);
  assert.match(h, /alt="&quot; onerror=&quot;alert\(1\)"/);
});

test('XSS: Link-Text kann keine Attribute ausbrechen', () => {
  const h = html('[a" onclick="alert(1)](https://x.de "t" onmouseover="y")');
  const attrs = [...h.matchAll(/<a ([^>]*)>/g)].flatMap((m) => [...m[1].matchAll(/([a-z-]+)="[^"]*"/g)].map((x) => x[1]));
  assert.deepEqual(attrs.filter((n) => !['href', 'target', 'rel'].includes(n)), [], h);
  assert.ok(!h.includes('"onmouseover') && !/<[^>]* onclick=/.test(h));
});

test('sichereUrl', () => {
  assert.equal(sichereUrl('https://a.de/x?y=1'), 'https://a.de/x?y=1');
  assert.equal(sichereUrl('/uploads/a.png'), '/uploads/a.png');
  assert.equal(sichereUrl('#anker'), '#anker');
  assert.equal(sichereUrl('javascript:alert(1)'), null);
  assert.equal(sichereUrl('mailto:a@b.de', { nurBild: true }), null);
  assert.equal(sichereUrl(''), null);
  assert.equal(sichereUrl(undefined), null);
});

test('AST: Ränder und kaputte Eingaben stürzen nicht ab', () => {
  for (const s of ['', null, undefined, '[', '](', '**', '![', '[a](', '`', '> ', '- ', '#', '```', '*a', '[[[[', '((((', '\\']) {
    assert.doesNotThrow(() => { parseMarkdown(s); parseInline(String(s ?? '')); });
  }
  assert.equal(parseMarkdown('').length, 0);
});

test('harter Zeilenumbruch', () => {
  assert.equal(html('a  \nb'), '<p>a<br/>b</p>');
  assert.equal(html('a\nb'), '<p>a b</p>');
});
