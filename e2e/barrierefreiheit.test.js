// Szenario 8: Barrierefreiheit (leicht): Skip-Link, Fokus, Überschriften, Alt-Texte, Labels.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { anmelden, api, apiAnmelden, beitragAnlegen, erzeugePng, neueSeite, rahmen } from './helpers.js';

describe('Barrierefreiheit', () => {
  const z = rahmen({ before, after });
  const stand = {};

  before(async () => {
    const cookie = await apiAnmelden(z.stack, z.stack.a);
    const up = await api(z.stack, 'POST', '/api/uploads', { cookie, roh: erzeugePng(30, 20), typ: 'image/png' });
    assert.equal(up.status, 201);
    stand.post = await beitragAnlegen(z.stack, cookie, {
      title: 'Mit Bildern', published: true, tags: ['bild'], coverImage: up.daten.url,
      body: `## Zwischentitel\n\nText mit Bild:\n\n![Ein türkises Rechteck](${up.daten.url})\n`,
    });
    stand.entwurf = await beitragAnlegen(z.stack, cookie, { title: 'Ein Entwurf', body: 'Text.', published: false });
  });

  /** Beschreibung des fokussierten Elements samt Fokus-Darstellung. */
  const fokus = (page) => page.evaluate(() => {
    const el = document.activeElement;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      el: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} "${(el.getAttribute('aria-label') || el.textContent || el.value || '').trim().slice(0, 30)}"`,
      outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0,
      schatten: s.boxShadow !== 'none',
      sichtbar: r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth,
      body: el === document.body,
    };
  });

  test('erster Tab-Stopp ist der Skip-Link, er wird sichtbar und springt zum Inhalt', async () => {
    const page = await neueSeite(z.browser, z.stack);
    for (const pfad of ['/', '/blog', '/login', `/blog/${stand.post.slug}`]) {
      await page.goto(pfad);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: 'Zum Inhalt springen' });
      await expect(skip).toBeFocused();
      const f = await fokus(page);
      assert.ok(f.sichtbar, `${pfad}: Skip-Link muss bei Fokus im Sichtfeld sein`);
      assert.ok(f.outline || f.schatten, `${pfad}: Skip-Link ohne Fokusring`);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`${pfad.replace(/[/]/g, '\\/')}#inhalt$`));
      await expect.poll(() => page.evaluate(() => document.activeElement?.id === 'inhalt'), `${pfad}: Fokus im Hauptbereich`);
      // der nächste Tab landet im Inhalt, nicht wieder in der Navigation
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('header.nav')), false, `${pfad}: Tab nach Sprung bleibt nicht in der Navigation`);
    }
    await page.context().close();
  });

  test('sichtbarer Fokus bei allen Tab-Stopps (Start, Login, Blog)', async () => {
    const page = await neueSeite(z.browser, z.stack);
    for (const pfad of ['/', '/login', '/blog']) {
      await page.goto(pfad);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const stopps = [];
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab');
        let f = await fokus(page);
        if (f.body) break; // einmal durch die Seite
        // Der Browser scrollt weich zum Fokus: warten, bis das Element im Sichtfeld ist.
        await expect.poll(async () => { f = await fokus(page); return f.sichtbar; }, `Fokus ${f.el} im Sichtfeld`).catch(() => {});
        stopps.push(f);
      }
      assert.ok(stopps.length >= 5, `${pfad}: zu wenige Tab-Stopps (${stopps.length})`);
      for (const f of stopps) {
        assert.ok(f.outline || f.schatten, `${pfad}: kein Fokusring bei ${f.el}`);
        assert.ok(f.sichtbar, `${pfad}: fokussiertes Element ${f.el} liegt außerhalb des Sichtfelds`);
      }
    }
    await page.context().close();
  });

  test('Fokusring auch in Formularfeldern des Editors', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await anmelden(page, z.stack.a);
    await page.goto('/editor');
    for (const feld of ['Titel', 'Text (Markdown)', 'Tags']) {
      await page.getByLabel(feld).focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const f = await fokus(page);
      assert.ok(f.outline || f.schatten, `Kein Fokusring bei ${feld} (${f.el})`);
    }
    await page.getByLabel(/Veröffentlicht/).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const f = await fokus(page);
    assert.ok(f.outline || f.schatten, `Kein Fokusring bei der Checkbox (${f.el})`);
    await page.context().close();
  });

  /** Überschriften der Seite als Liste von Ebenen. */
  const ebenen = (page) => page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter((h) => h.getClientRects().length).map((h) => Number(h.tagName[1])));

  async function seiten(page) {
    return [
      ['Start', '/', () => page.getByRole('region', { name: 'Unsere Haltung' }).waitFor()],
      ['Blog', '/blog', () => page.getByRole('heading', { name: 'Mit Bildern' }).waitFor()],
      ['Blog leer gesucht', '/blog?q=gibtesnicht', () => page.getByRole('heading', { name: 'Nichts gefunden' }).waitFor()],
      ['Beitrag', `/blog/${stand.post.slug}`, () => page.getByRole('heading', { name: 'Zwischentitel' }).waitFor()],
      ['Login', '/login', () => page.getByLabel('Passwort').waitFor()],
      ['404', '/gibt-es-nicht', () => page.getByRole('heading', { name: 'Hier ist nichts' }).waitFor()],
    ];
  }

  test('genau eine h1 pro Seite (ausgeloggt)', async () => {
    const page = await neueSeite(z.browser, z.stack);
    for (const [name, pfad, bereit] of await seiten(page)) {
      await page.goto(pfad);
      await bereit();
      const h = await ebenen(page);
      assert.equal(h.filter((e) => e === 1).length, 1, `${name}: ${h.filter((e) => e === 1).length} h1, Ebenen ${h}`);
    }
    await page.context().close();
  });

  test('genau eine h1 pro Seite (angemeldet)', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await anmelden(page, z.stack.a);
    for (const [name, pfad, bereit] of [
      ['Meine Beiträge', '/meine-beitraege', () => page.getByRole('link', { name: 'Ein Entwurf', exact: true }).waitFor()],
      ['Editor neu (leer)', '/editor', () => page.getByLabel('Titel').waitFor()],
      ['Entwurf ansehen', `/blog/${stand.entwurf.slug}`, () => page.getByText('Entwurf, nur für Dich sichtbar').waitFor()],
    ]) {
      await page.goto(pfad);
      await bereit();
      const h = await ebenen(page);
      assert.equal(h.filter((e) => e === 1).length, 1, `${name}: ${h.filter((e) => e === 1).length} h1, Ebenen ${h}`);
    }
    await page.context().close();
  });

  // Bekannter Fehler (siehe Bericht): Die Vorschau im Editor rendert den Titel als weitere h1.
  test('Editor mit Titel hat weiterhin nur eine h1', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await anmelden(page, z.stack.a);
    await page.goto('/editor');
    await page.getByLabel('Titel').fill('Ein Titel');
    await expect(page.getByRole('region', { name: 'Vorschau' }).getByText('Ein Titel')).toBeVisible();
    const h = await ebenen(page);
    assert.equal(h.filter((e) => e === 1).length, 1, `Neu mit Titel: Ebenen ${h}`);
    await page.context().close(); // ungespeicherte Änderungen: keine Warnung beim Schließen
    const page2 = await neueSeite(z.browser, z.stack);
    await anmelden(page2, z.stack.a);
    await page2.goto(`/editor/${stand.post.id}`);
    await expect.poll(async () => (await page2.getByLabel('Titel').inputValue()) !== '', 'Formular geladen');
    const h2 = await ebenen(page2);
    assert.equal(h2.filter((e) => e === 1).length, 1, `Bearbeiten: Ebenen ${h2}`);
    await page2.context().close();
  });

  // Bekannter Fehler (siehe Bericht): Blog-Liste springt von h1 auf h3.
  test('Überschriften überspringen keine Ebene', async () => {
    const page = await neueSeite(z.browser, z.stack);
    const fehler = [];
    for (const [name, pfad, bereit] of await seiten(page)) {
      if (name === 'Beitrag') continue; // Überschriften im Beitragstext wählt die Autorin selbst (## nach h1 ist ihre Wahl)
      await page.goto(pfad);
      await bereit();
      const h = await ebenen(page);
      h.forEach((e, i) => { if (i > 0 && e > h[i - 1] + 1) fehler.push(`${name}: h${h[i - 1]} -> h${e}`); });
    }
    assert.deepEqual(fehler, []);
    await page.context().close();
  });

  test('alle Bilder haben ein alt-Attribut, inhaltliche Bilder einen Text', async () => {
    const page = await neueSeite(z.browser, z.stack);
    const gast = await seiten(page);
    const alle = [...gast];
    for (let durchgang = 0; durchgang < 2; durchgang++) {
      if (durchgang === 1) {
        await anmelden(page, z.stack.a);
        alle.length = 0;
        alle.push(['Editor mit Bild', `/editor/${stand.post.id}`, async () => { await page.getByRole('img', { name: 'Vorschau des Cover-Bilds' }).waitFor(); }]);
      }
      for (const [name, pfad, bereit] of alle) {
      await page.goto(pfad);
      await bereit();
      const ohne = await page.evaluate(() => [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.getAttribute('src')));
      assert.deepEqual(ohne, [], `${name}: Bilder ohne alt`);
      }
    }
    await page.goto(`/blog/${stand.post.slug}`);
    await expect(page.getByRole('img', { name: 'Ein türkises Rechteck' })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('img', { name: 'Die Netten von Oben' })).toBeVisible();
    await page.context().close();
  });

  test('Formularfelder haben Labels, Knöpfe und Links haben Namen, Seite hat lang und main', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await anmelden(page, z.stack.a);
    for (const [name, pfad, bereit] of [
      ['Login', '/login', () => page.getByRole('heading', { name: 'Du bist angemeldet' }).waitFor()],
      ['Blog', '/blog', () => page.getByLabel('Suche im Blog').waitFor()],
      ['Editor', '/editor', () => page.getByLabel('Titel').waitFor()],
      ['Start', '/', () => page.getByRole('region', { name: 'Unsere Apps' }).waitFor()],
    ]) {
      await page.goto(pfad);
      await bereit();
      const befund = await page.evaluate(() => {
        const sichtbar = (el) => el.getClientRects().length > 0 || el.matches('input[type=file],input[type=checkbox]');
        const name = (el) => {
          if (el.getAttribute('aria-label')) return el.getAttribute('aria-label').trim();
          const by = el.getAttribute('aria-labelledby');
          if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim();
          if (el.labels?.length) return [...el.labels].map((l) => l.textContent).join(' ').trim();
          return (el.textContent || el.getAttribute('title') || '').trim();
        };
        const felder = [...document.querySelectorAll('input:not([type=hidden]), textarea, select')].filter(sichtbar);
        const bedienelemente = [...document.querySelectorAll('a[href], button')].filter(sichtbar);
        return {
          felderOhneLabel: felder.filter((f) => !f.labels?.length && !f.getAttribute('aria-label') && !f.getAttribute('aria-labelledby')).map((f) => f.outerHTML.slice(0, 80)),
          ohneName: bedienelemente.filter((b) => !name(b) && !b.querySelector('img[alt]:not([alt=""])')).map((b) => b.outerHTML.slice(0, 80)),
          lang: document.documentElement.lang,
          mains: document.querySelectorAll('main').length,
          doppelteIds: [...document.querySelectorAll('[id]')].map((e) => e.id).filter((id, i, a) => a.indexOf(id) !== i),
        };
      });
      assert.deepEqual(befund.felderOhneLabel, [], `${name}: Felder ohne Label`);
      assert.deepEqual(befund.ohneName, [], `${name}: Links/Knöpfe ohne Namen`);
      assert.equal(befund.lang, 'de');
      assert.equal(befund.mains, 1);
      assert.deepEqual(befund.doppelteIds, [], `${name}: doppelte IDs`);
    }
    // und die Felder sind über ihre sichtbaren Labels auffindbar
    await page.goto('/editor');
    for (const label of ['Titel', 'Text (Markdown)', 'Tags', 'Cover-Bild', 'Bild einfügen']) await expect(page.getByLabel(label)).toHaveCount(1);
    await page.getByRole('button', { name: /Abmelden/ }).click();
    await page.goto('/login');
    for (const label of ['Name', 'Passwort']) await expect(page.getByLabel(label)).toBeVisible();
    await page.context().close();
  });
});
