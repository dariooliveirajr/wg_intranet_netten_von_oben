// Szenario 7: Bearbeiten, Löschen, Alt-Slug-Weiterleitung, 404, Zurück-Knopf, Deep-Link-Reload, Mobil-Menü.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { HANDY, beitragAnlegen, beitragSchreiben, neueSeite, rahmen } from './helpers.js';

const hauptnav = (page) => page.getByRole('navigation', { name: 'Hauptnavigation' });

describe('Navigation und Bearbeiten', () => {
  const z = rahmen({ before, after });
  const stand = {};

  test('Bearbeiten: Änderungen speichern, neuer Titel, Warnung bei Abbruch', async () => {
    const page = await neueSeite(z.browser, z.stack);
    const t = await beitragSchreiben(page, { name: 'Alex', titel: 'Alter Titel', text: 'Alter Text.', tags: 'alt' });
    stand.altSlug = t.slug;
    await page.getByRole('link', { name: 'Bearbeiten' }).click();
    await expect(page).toHaveURL(`/editor/${t.slug}`);
    await expect.poll(async () => (await page.getByLabel('Titel').inputValue()) === 'Alter Titel', 'Formular vorbelegt');
    assert.equal(await page.getByLabel('Text (Markdown)').inputValue(), 'Alter Text.');

    // Ungespeicherte Änderungen: Abbrechen fragt nach, „Abbrechen“ im Dialog bleibt im Editor
    await page.getByLabel('Titel').fill('Neuer Titel');
    await expect(page.getByText('Ungespeicherte Änderungen')).toBeVisible();
    await page.getByRole('link', { name: 'Abbrechen' }).click();
    await expect.poll(() => page.dialoge.length > 0, 'Rückfrage erschien');
    assert.match(page.dialoge[0], /^confirm: .*ungespeicherte Änderungen/);
    await expect(page).toHaveURL(`/editor/${t.slug}`);

    await page.getByLabel('Text (Markdown)').fill('Neuer Text mit **Fett**.');
    await page.getByLabel('Tags').fill('neu, frisch');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page).toHaveURL('/blog/neuer-titel');
    await expect(page.getByRole('heading', { name: 'Neuer Titel', level: 1 })).toBeVisible();
    await expect(page.locator('.artikel strong')).toContainText('Fett');
    await expect(page.getByRole('link', { name: '#frisch' })).toBeVisible();
    await expect(page.getByRole('link', { name: '#alt' })).toHaveCount(0);
    // das Bearbeiten-Recht bleibt trotz neuem Slug (Token hängt an der Beitrags-ID)
    await expect(page.getByRole('link', { name: 'Bearbeiten' })).toBeVisible();
    await page.context().close();
  });

  test('Alt-Slug-Weiterleitung: der alte Link führt zum umbenannten Beitrag', async () => {
    const gast = await neueSeite(z.browser, z.stack);
    await gast.goto(`/blog/${stand.altSlug}`);
    await expect(gast.getByRole('heading', { name: 'Neuer Titel', level: 1 })).toBeVisible();
    await expect(gast).toHaveURL('/blog/neuer-titel');
    assert.deepEqual(gast.probleme, []);

    // auch über den Bearbeitungs-Pfad /beitrag/<alt> und mit Zurück-Knopf
    await gast.goto(`/beitrag/${stand.altSlug}`);
    await expect(gast).toHaveURL('/blog/neuer-titel');

    const res = await fetch(`${z.stack.baseUrl}/api/posts/${stand.altSlug}`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { redirectTo: 'neuer-titel' });
    await gast.context().close();
  });

  test('Bearbeitungslink mit altem Slug: Weiterleitung behält den Token', async () => {
    const p = await beitragAnlegen(z.stack, { authorName: 'Robin', title: 'Vorher', body: 'Text.' });
    const eigen = await neueSeite(z.browser, z.stack);
    await eigen.goto(`/beitrag/${p.slug}#bearbeiten=${p.editToken}`);
    await eigen.getByRole('link', { name: 'Bearbeiten' }).click();
    await expect.poll(async () => (await eigen.getByLabel('Titel').inputValue()) === 'Vorher', 'Formular vorbelegt');
    await eigen.getByLabel('Titel').fill('Nachher');
    await eigen.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(eigen).toHaveURL('/blog/nachher');

    const anderer = await neueSeite(z.browser, z.stack);
    await anderer.goto(`/beitrag/vorher#bearbeiten=${p.editToken}`);
    await expect(anderer).toHaveURL('/blog/nachher');
    await expect(anderer.getByRole('link', { name: 'Bearbeiten' })).toBeVisible();
    await anderer.context().close();
    await eigen.context().close();
  });

  test('Löschen mit Bestätigung: Abbrechen behält, „Ja, löschen“ entfernt', async () => {
    const page = await neueSeite(z.browser, z.stack);
    const t = await beitragSchreiben(page, { name: 'Alex', titel: 'Zweiter Beitrag', text: 'Zum Löschen.' });
    await page.getByRole('button', { name: 'Löschen' }).click();
    const frage = page.getByRole('alertdialog');
    await expect(frage).toContainText('Beitrag wirklich löschen?');
    await frage.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(frage).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Zweiter Beitrag', level: 1 })).toBeVisible();
    assert.equal((await fetch(`${z.stack.baseUrl}/api/posts/${t.slug}`)).status, 200);

    await page.getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Ja, löschen' }).click();
    await expect(page).toHaveURL('/blog');
    await expect(page.getByRole('link', { name: 'Zweiter Beitrag' })).toHaveCount(0);
    assert.equal((await fetch(`${z.stack.baseUrl}/api/posts/${t.slug}`)).status, 404);

    await page.goto(`/blog/${t.slug}`);
    await expect(page.getByRole('heading', { name: 'Hier ist nichts', level: 1 })).toBeVisible();
    await page.context().close();
  });

  test('404-Seite für unbekannte Pfade, API und Uploads', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/gibt-es-nicht');
    await expect(page.getByRole('heading', { name: 'Hier ist nichts', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle('404 – Die Netten von Oben');
    await page.getByRole('link', { name: 'Zur Startseite' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

    await page.goto('/blog/gibt-es-nicht');
    await expect(page.getByText('Diesen Beitrag gibt es nicht')).toBeVisible();

    const api = await fetch(`${z.stack.baseUrl}/api/gibt-es-nicht`);
    assert.equal(api.status, 404);
    assert.match((await api.json()).error, /Nicht gefunden/);
    assert.equal((await fetch(`${z.stack.baseUrl}/uploads/${'0'.repeat(32)}.png`)).status, 404);
    assert.equal((await fetch(`${z.stack.baseUrl}/fehlt.js`)).status, 404);
    await page.context().close();
  });

  test('Browser-Zurück und -Vor folgen der App-Navigation', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/');
    await hauptnav(page).getByRole('link', { name: 'Blog' }).click();
    await expect(page).toHaveURL('/blog');
    await page.getByRole('link', { name: 'Neuer Titel' }).click();
    await expect(page).toHaveURL('/blog/neuer-titel');
    await expect(page.getByRole('heading', { name: 'Neuer Titel', level: 1 })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL('/blog');
    await expect(page.getByRole('heading', { name: 'Blog', level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('region', { name: 'Unsere Apps' })).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL('/blog');
    await page.goForward();
    await expect(page.getByRole('heading', { name: 'Neuer Titel', level: 1 })).toBeVisible();
    await page.context().close();
  });

  test('Deep-Link und Reload einer Beitragsseite (SPA-Fallback)', async () => {
    const page = await neueSeite(z.browser, z.stack);
    const antwort = await page.goto('/blog/neuer-titel');
    assert.equal(antwort.status(), 200);
    await expect(page.getByRole('heading', { name: 'Neuer Titel', level: 1 })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Neuer Titel', level: 1 })).toBeVisible();
    await expect(page).toHaveURL('/blog/neuer-titel');
    await expect(page).toHaveTitle('Neuer Titel – Die Netten von Oben');
    // Hash-Sprung zu den Apps auf der Startseite
    await page.goto('/#apps');
    await expect(page.getByRole('heading', { name: 'Unsere Apps' })).toBeVisible();
    assert.deepEqual(page.probleme, [], 'keine Fehler im Verlauf');
    await page.context().close();
  });

  test('Handy: Menü öffnet und schließt, Navigation funktioniert, kein Überlauf', async () => {
    const page = await neueSeite(z.browser, z.stack, { viewport: HANDY });
    await page.goto('/');
    const knopf = page.getByRole('button', { name: 'Menü' });
    await expect(knopf).toBeVisible();
    await expect(knopf).toHaveAttribute('aria-expanded', 'false');
    await expect(hauptnav(page).getByRole('link', { name: 'Blog' })).toBeHidden();

    await knopf.click();
    const zu = page.getByRole('button', { name: 'Schließen' });
    await expect(zu).toHaveAttribute('aria-expanded', 'true');
    await expect(hauptnav(page).getByRole('link', { name: 'Blog' })).toBeVisible();
    await expect(hauptnav(page).getByRole('link', { name: 'Beitrag schreiben' })).toBeVisible();
    await zu.click();
    await expect(hauptnav(page).getByRole('link', { name: 'Blog' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menü' })).toHaveAttribute('aria-expanded', 'false');

    // Link im Menü navigiert und schließt das Menü
    await page.getByRole('button', { name: 'Menü' }).click();
    await hauptnav(page).getByRole('link', { name: 'Blog' }).click();
    await expect(page).toHaveURL('/blog');
    await expect(page.getByRole('heading', { name: 'Blog', level: 1 })).toBeVisible();
    await expect(hauptnav(page).getByRole('link', { name: 'Blog' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menü' })).toBeVisible();

    // Der Button „Beitrag schreiben“ steht auch im Handy-Menü und führt zum Editor
    await page.getByRole('button', { name: 'Menü' }).click();
    await hauptnav(page).getByRole('link', { name: 'Beitrag schreiben' }).click();
    await expect(page).toHaveURL('/editor');
    await expect(page.getByRole('heading', { name: 'Neuer Beitrag', level: 1 })).toBeVisible();

    // Kein horizontaler Überlauf auf den Hauptseiten
    for (const pfad of ['/', '/blog', '/blog/neuer-titel', '/editor']) {
      await page.goto(pfad);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      const breiten = await page.evaluate(() => ({ inhalt: document.documentElement.scrollWidth, fenster: window.innerWidth }));
      assert.ok(breiten.inhalt <= breiten.fenster, `${pfad}: horizontaler Überlauf ${breiten.inhalt} > ${breiten.fenster}`);
    }
    await page.context().close();
  });

  test('Desktop: Menü-Knopf ist verborgen, Links stehen offen', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Menü' })).toBeHidden();
    await expect(hauptnav(page).getByRole('link', { name: 'Blog' })).toBeVisible();
    await page.context().close();
  });
});
