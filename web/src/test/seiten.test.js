import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { laden } from './helfer.js';

const E = await laden(fileURLToPath(new URL('./render-eintrag.jsx', import.meta.url)));
const renderToString = (el) => E.renderToString(el).replace(/<!-- -->/g, '');

const post = {
  id: 3, slug: 'kochen-fuer-alle', title: 'Kochen für alle <b>', excerpt: 'Es gab Linsen.', author: 'tester',
  tags: ['kochen', 'küche'], coverImage: '/uploads/abc.png', published: true,
  createdAt: '2026-11-30T12:00:00.000Z', updatedAt: '2026-11-30T12:00:00.000Z', body: '# Hallo\n\nText mit [Link](javascript:alert(1)).\n\n- eins\n- zwei',
};
const KEINE_MODERATION = { admin: false, moderation: false };
const mitRouter = (kind, moderation = KEINE_MODERATION) => h(E.RouterProvider, { url: '/' }, h(E.ModerationProvider, { startStatus: moderation }, kind));

for (const [url, erwartet] of [
  ['/', 'Die Netten von Oben'], ['/blog', 'Blog'], ['/blog/x', 'Beitrag wird geladen'], ['/beitrag/x', 'Beitrag wird geladen'],
  ['/editor', 'Dein Name'], ['/nichts', 'Hier ist nichts'],
]) {
  test(`App ${url} rendert ohne Absturz`, () => {
    const out = renderToString(h(E.App, { url, moderation: KEINE_MODERATION }));
    assert.match(out, new RegExp(erwartet));
    assert.match(out, /<main id="inhalt"/);
    assert.match(out, /Hauptnavigation/);
  });
}

test('Navigation: Start, Blog, Apps und auffälliger Button „Beitrag schreiben“, kein Login, keine Konten', () => {
  const out = renderToString(h(E.App, { url: '/', moderation: KEINE_MODERATION }));
  const nav = /<nav[^]*?<\/nav>/.exec(out)[0];
  assert.match(nav, />Start</);
  assert.match(nav, />Blog</);
  assert.match(nav, />Apps</);
  assert.match(nav, /href="\/editor" class="btn nav__schreiben">Beitrag schreiben</);
  for (const verboten of [/Anmelden/, /Abmelden/, /Meine Beiträge/, /\/login/, /Konto/]) assert.doesNotMatch(out, verboten);
  assert.doesNotMatch(out, /Moderation/); // Footer-Link nur, wenn der Server Moderation anbietet
});

test('Footer: Moderationslink nur bei aktivierter Moderation, als Admin „Moderation beenden“', () => {
  const R = (m) => renderToString(h(E.App, { url: '/nichts', moderation: m }));
  assert.match(R({ admin: false, moderation: true }), /<button[^>]*aria-expanded="false"[^>]*>Moderation<\/button>/);
  assert.doesNotMatch(R(KEINE_MODERATION), /Moderation/);
  const admin = R({ admin: true, moderation: true });
  assert.match(admin, /Moderation beenden/);
  assert.match(admin, /Moderation ist aktiv/);
});

test('Moderationsformular: Label, Passwortfeld, Fehler', () => {
  const out = renderToString(mitRouter(h(E.ModerationZugang), { admin: false, moderation: true }));
  assert.match(out, /aria-controls="moderation-formular"/);
  assert.doesNotMatch(out, /type="password"/); // erst nach dem Aufklappen
});

test('Editor rendert mit Namensfeld, Hinweis, ohne Entwurf-Optionen', () => {
  const ed = renderToString(h(E.App, { url: '/editor', moderation: KEINE_MODERATION }));
  assert.match(ed, /Textformatierung/);
  assert.match(ed, /for="ed-name"/);
  assert.match(ed, /Dein Name/);
  assert.match(ed, /for="ed-titel"/);
  assert.match(ed, /Vorschau/);
  assert.match(ed, /sofort für alle im WLAN sichtbar/);
  assert.match(ed, /Hass gegen Menschen/);
  assert.match(ed, /Nazipropaganda/);
  assert.match(ed, /Veröffentlichen<\/button>/);
  for (const verboten of [/Entwurf/, /ed-veroeffentlicht/, /type="checkbox"/]) assert.doesNotMatch(ed, verboten);
});

test('Startseite: Haltung mit allen Stickern, Hero mit Logo', () => {
  const out = renderToString(h(E.Haltung));
  for (const s of ['kein-platz-fuer-nazis', 'gegen-krieg', 'stoppt-polizeigewalt', 'queer-willkommen', 'alle-menschen-willkommen']) assert.ok(out.includes(`${s}.svg`), s);
  assert.match(out, /Gegen Faschismus/);
  assert.match(renderToString(mitRouter(h(E.Willkommen))), /logo-transparent\.svg/);
});

test('Apps-Raster: Daten, Leerzustand, Fehler, Laden', () => {
  const R = (p) => renderToString(mitRouter(h(E.AppsAbschnitt, p)));
  const apps = [{ name: 'Blog', description: 'Neuigkeiten', url: '/blog', icon: '✎' }, { name: 'Extern', description: 'x', url: 'https://example.org', icon: '' }];
  const out = R({ apps, laedt: false });
  assert.match(out, /Neuigkeiten/);
  assert.match(out, /rel="noopener noreferrer"/);
  assert.match(R({ apps: [], laedt: false }), /Noch keine Apps/);
  assert.match(R({ fehler: new Error('kaputt'), laedt: false }), /role="alert"[^]*kaputt/);
  assert.match(R({ laedt: true }), /role="status"/);
});

test('Blog-Liste: Karten, Escaping, leer, Fehler', () => {
  const R = (p) => renderToString(mitRouter(h(E.BlogListe, { seite: 1, q: '', tag: '', ...p })));
  const out = R({ daten: { posts: [post], total: 25, page: 1, pageSize: 10 } });
  assert.match(out, /Kochen für alle &lt;b&gt;/);
  assert.ok(!out.includes('<b>'));
  assert.match(out, /30\. November 2026/);
  assert.match(out, /#kochen/);
  assert.match(out, /Seite 3/);
  assert.match(R({ daten: { posts: [], total: 0, page: 1, pageSize: 10 }, q: 'xyz' }), /Nichts gefunden/);
  assert.match(R({ daten: { posts: [], total: 0, page: 1, pageSize: 10 } }), /Noch keine Beiträge/);
  assert.match(R({ fehler: new Error('Nope') }), /Nope/);
  assert.match(R({ laedt: true }), /Beiträge werden geladen/);
});

test('Beitragsseite: Markdown sicher, Buttons nur mit Bearbeitungsrecht, Autorname als Text', () => {
  const R = (p) => renderToString(mitRouter(h(E.BeitragAnsicht, { post, ...p })));
  const out = R({ darfAendern: true });
  assert.match(out, /<h1 class="beitrag__titel">/);
  assert.match(out, /<h2>Hallo<\/h2>/);
  assert.ok(!out.includes('javascript:'));
  assert.match(out, /Bearbeiten/);
  assert.match(out, /Löschen/);
  assert.match(out, /href="\/editor\/kochen-fuer-alle"/);
  const ohne = R({ darfAendern: false });
  assert.ok(!ohne.includes('Löschen'));
  assert.ok(!ohne.includes('Bearbeiten'));
  assert.doesNotMatch(ohne, /Entwurf/);
  assert.match(R({ darfAendern: true, ausModeration: true }), /Moderation/);
  const xss = R({ darfAendern: false, post: { ...post, author: '<img src=x onerror=alert(1)>' } });
  assert.ok(!xss.includes('<img src=x'));
  assert.match(xss, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('Titelbild: Karte schneidet um den Fokuspunkt zu, die Beitragsseite zeigt es ganz', () => {
  const karte = (p) => renderToString(mitRouter(h(E.PostKarte, { post: { ...post, ...p } })));
  assert.match(karte({ coverFocus: { x: 30, y: 10 } }), /class="post-karte__bild"[^>]*style="object-position:30% 10%"/);
  assert.doesNotMatch(karte({ coverFocus: null }), /object-position/);
  const seite = renderToString(mitRouter(h(E.BeitragAnsicht, { post: { ...post, coverFocus: { x: 30, y: 10 } } })));
  assert.match(seite, /class="beitrag__cover"/);
  assert.doesNotMatch(seite, /object-position/);
});

test('Editor: Bildausschnitt per Fokuspunkt, mit Kartenvorschau und Zurücksetzen', () => {
  const start = { authorName: 'Sam', title: 'T', body: 'x', tagsText: '', coverImage: '/uploads/x.png', coverFocus: { x: 30, y: 10 } };
  const out = renderToString(mitRouter(h(E.EditorFormular, { start, istNeu: false, postId: 3, token: 'tok' })));
  assert.match(out, /Bildausschnitt für die Karte wählen\. Jetzt: 30 % von links, 10 % von oben/);
  assert.match(out, /class="fokus-waehler__punkt" style="left:30%;top:10%"/);
  assert.match(out, /So schneidet die Karte zu/);
  assert.match(out, /Ausschnitt zurücksetzen/);
  const mitte = renderToString(mitRouter(h(E.EditorFormular, { start: { ...start, coverFocus: null }, istNeu: false, postId: 3, token: 'tok' })));
  assert.match(mitte, /Jetzt: Bildmitte/);
  assert.doesNotMatch(mitte, /Ausschnitt zurücksetzen/);
  const ohneBild = renderToString(mitRouter(h(E.EditorFormular, { start: { ...start, coverImage: '', coverFocus: null } })));
  assert.doesNotMatch(ohneBild, /fokus-waehler/);
});

test('Kommentare unter Beiträgen: Liste, Zahl, Formular; Nur-Lese-Ansicht ohne Formular', () => {
  const comments = [
    { id: 1, author: 'Cem', body: '**Lecker!**', createdAt: '2026-12-01T10:00:00.000Z' },
    { id: 2, author: '<b>Dana</b>', body: 'Mehr davon', createdAt: '2026-12-02T10:00:00.000Z' },
  ];
  const R = (p) => renderToString(mitRouter(h(E.BeitragKommentare, { post: { ...post, comments }, ...p })));
  const out = R({});
  assert.match(out, /Kommentare <span class="reiter__zahl">2<\/span>/);
  assert.match(out, /<strong>Lecker!<\/strong>/);
  assert.match(out, /&lt;b&gt;Dana&lt;\/b&gt;/);
  assert.match(out, /Kommentar schreiben/);
  assert.doesNotMatch(out, />Löschen</); // ohne Token und ohne Moderation
  assert.match(R({ admin: true }), />Löschen</);
  const leer = renderToString(mitRouter(h(E.BeitragKommentare, { post: { ...post, comments: [] } })));
  assert.match(leer, /Noch keine Kommentare\. Schreib den ersten!/);
  const nurLesen = R({ nurLesen: true, admin: true });
  assert.doesNotMatch(nurLesen, /Kommentar schreiben/);
  assert.doesNotMatch(nurLesen, />Löschen</);
  assert.match(nurLesen, /Komm vorbei/);
});

test('Karte zeigt die Zahl der Kommentare', () => {
  const karte = (n) => renderToString(mitRouter(h(E.PostKarte, { post: { ...post, commentCount: n } })));
  assert.match(karte(1), /· 1 Kommentar</);
  assert.match(karte(3), /· 3 Kommentare</);
  assert.doesNotMatch(karte(0), /Kommentar/);
});

test('Beitragsseite: Bearbeitungslink zum Aufheben nur, wenn übergeben', () => {
  const R = (p) => renderToString(mitRouter(h(E.BeitragAnsicht, { post, darfAendern: true, ...p })));
  const out = R({ bearbeitungslink: 'http://wg.local/beitrag/kochen-fuer-alle#bearbeiten=abc' });
  assert.match(out, /Bearbeitungslink für ein anderes Gerät/);
  assert.match(out, /#bearbeiten=abc/);
  assert.doesNotMatch(R({}), /Bearbeitungslink/);
});

test('Leere Listen: Aufforderung zum Schreiben statt Anmelden', () => {
  const blog = renderToString(mitRouter(h(E.BlogListe, { seite: 1, q: '', tag: '', daten: { posts: [], total: 0, page: 1, pageSize: 10 } })));
  assert.match(blog, /href="\/editor"[^>]*>Beitrag schreiben</);
  const start = renderToString(mitRouter(h(E.NeuesteBeitraege, { daten: { posts: [] }, laedt: false })));
  assert.match(start, /Noch nichts da/);
  assert.match(start, /href="\/editor"/);
  assert.doesNotMatch(start, /Anmelden|login/);
});

test('Token-Speicher: merken, lesen, vergessen; gesperrter Speicher wirft nicht', () => {
  const T = E.Token;
  const speicher = new Map();
  const fake = { getItem: (k) => speicher.get(k) ?? null, setItem: (k, v) => speicher.set(k, v), removeItem: (k) => speicher.delete(k) };
  assert.equal(T.merkeToken(7, 'tok', fake), true);
  assert.equal(T.holeToken(7, fake), 'tok');
  assert.equal(T.holeToken(8, fake), '');
  T.vergissToken(7, fake);
  assert.equal(T.holeToken(7, fake), '');
  T.merkeName('Sam', fake);
  assert.equal(T.holeName(fake), 'Sam');
  const kaputt = { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('gesperrt'); }, removeItem() { throw new Error('gesperrt'); } };
  assert.equal(T.merkeToken(1, 'x', kaputt), false);
  assert.equal(T.holeToken(1, kaputt), '');
  assert.equal(T.holeName(kaputt), '');
  assert.doesNotThrow(() => { T.vergissToken(1, kaputt); T.merkeName('x', kaputt); });
  assert.equal(T.merkeToken(1, 'x', null), false);
  assert.equal(T.lokalerSpeicher(), null); // kein window im Node-Test
});

test('Token aus dem Hash und Bearbeitungslink', () => {
  const t = 'A'.repeat(43);
  assert.equal(E.Token.tokenAusHash(`#bearbeiten=${t}`), t);
  assert.equal(E.Token.tokenAusHash(`bearbeiten=${t}`), t);
  for (const schlecht of ['', '#', '#bearbeiten=', '#bearbeiten=kurz', '#anker', `#bearbeiten=${t}&x=1`, `#bearbeiten=<script>${t}`]) assert.equal(E.Token.tokenAusHash(schlecht), '');
  assert.equal(E.Token.bearbeitenLink('mein-beitrag', t, 'http://wg.local'), `http://wg.local/beitrag/mein-beitrag#bearbeiten=${t}`);
});

test('Editor: bestehender Beitrag füllt das Formular, Vorschau nutzt den Renderer', () => {
  const start = { authorName: 'Sam', title: 'Titel', body: '## Unter\n\n**fett**', tagsText: 'a, b', coverImage: '/uploads/x.png' };
  const out = renderToString(mitRouter(h(E.EditorFormular, { start, istNeu: false, postId: 3, token: 'tok' })));
  assert.match(out, /value="Sam"/);
  assert.match(out, /value="Titel"/);
  assert.match(out, /<strong>fett<\/strong>/);
  assert.match(out, /Cover entfernen/);
  assert.match(out, /Erkannt: #a #b/);
  assert.match(out, />Speichern<\/button>/);
  assert.ok(!out.includes('Ungespeicherte Änderungen'));
});

test('Englisch: Konstanten der Seiten sind übersetzt', () => {
  const EN_ = (k) => E.I18n.t(k, undefined, 'en') !== k || k === 'Chef de Pasta' || k === 'Pilates & Matcha';
  const texte = [
    ...Object.values(E.STATUS_TEXT), ...E.REITER.map(([, x]) => x), ...E.SORTIERUNG.map(([, x]) => x), E.STEMPEL_TEXT,
    ...E.HALTUNG.flatMap((h) => [h.titel, h.text]), ...E.ALTERNATIV.flatMap((a) => [a.sticker, a.text, a.klein]),
  ];
  assert.deepEqual(texte.filter((k) => !EN_(k)), []);
});

test('Englisch: App rendert übersetzt, mit Umschalter zurück auf Deutsch', () => {
  try {
    const start = renderToString(h(E.App, { url: '/', moderation: KEINE_MODERATION, sprache: 'en' }));
    const nav = /<nav[^]*?<\/nav>/.exec(start)[0];
    assert.match(nav, />Home</);
    assert.match(nav, />Suggestions</);
    assert.match(nav, />Write a post</);
    assert.match(nav, /lang="de"[^>]*aria-label="Auf Deutsch umschalten"[^>]*>DE</);
    assert.match(start, /Where we stand/);
    assert.doesNotMatch(start, /Beitrag schreiben|Unsere Haltung|Hauptnavigation/);
    const blog = renderToString(h(E.App, { url: '/blog', moderation: KEINE_MODERATION, sprache: 'en' }));
    assert.match(blog, /Search the blog/);
    const editor = renderToString(h(E.App, { url: '/editor', moderation: KEINE_MODERATION, sprache: 'en' }));
    assert.match(editor, /Your name/);
    assert.match(editor, /Before you start writing:/);
    assert.match(renderToString(mitRouter(h(E.PostKarte, { post: { ...post, commentCount: 2 } }))), />30 November 2026<\/time> · by tester · 2 comments</);
  } finally {
    E.I18n.setzeSprache('de');
  }
  const de = renderToString(h(E.App, { url: '/', moderation: KEINE_MODERATION }));
  assert.match(de, /lang="en"[^>]*aria-label="Switch to English"[^>]*>EN</);
  assert.match(de, />Beitrag schreiben</);
});
