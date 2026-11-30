// Szenario 2 und 5: ohne Anmeldung schreiben, Bearbeiten mit Token im selben Browser,
// anderer Browser ohne Rechte, Bearbeitungslink, gesperrter localStorage, API-Gegenprobe.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { api, beitragAnlegen, beitragSchreiben, neueSeite, rahmen } from './helpers.js';

const hauptnav = (page) => page.getByRole('navigation', { name: 'Hauptnavigation' });

describe('Schreiben ohne Anmeldung', () => {
  const z = rahmen({ before, after });
  const stand = {};

  test('keine Anmeldung nötig: Navigation mit „Beitrag schreiben“, keine Konten-Texte', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/');
    await expect(hauptnav(page).getByRole('link', { name: 'Beitrag schreiben' })).toBeVisible();
    for (const name of ['Start', 'Blog', 'Apps']) await expect(hauptnav(page).getByRole('link', { name })).toBeVisible();
    for (const text of ['Anmelden', 'Abmelden', 'Meine Beiträge']) await expect(page.getByText(text, { exact: true })).toHaveCount(0);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Hier ist nichts', level: 1 })).toBeVisible();

    await hauptnav(page).getByRole('link', { name: 'Beitrag schreiben' }).click();
    await expect(page).toHaveURL('/editor');
    await expect(page.getByRole('heading', { name: 'Neuer Beitrag', level: 1 })).toBeVisible();
    // Hinweis zu Sichtbarkeit und Regeln, keine Entwurf-Optionen
    await expect(page.getByText('sofort für alle im WLAN sichtbar')).toBeVisible();
    await expect(page.getByText('Hass gegen Menschen')).toBeVisible();
    await expect(page.getByText('Nazipropaganda')).toBeVisible();
    await expect(page.getByLabel(/Veröffentlicht/)).toHaveCount(0);
    await expect(page.getByText('Entwurf')).toHaveCount(0);
    await page.context().close();
  });

  test('Name ist Pflicht, danach ist der Beitrag sofort sichtbar und der Name gemerkt', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/editor');
    await page.getByLabel('Titel').fill('Erster Beitrag ohne Konto');
    await page.getByLabel('Text (Markdown)').fill('Hallo aus dem **WLAN**.');
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(page.getByRole('alert')).toContainText('wie Du heißt');
    await expect(page).toHaveURL('/editor');

    await page.getByLabel('Dein Name').fill('Alex');
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(page.getByRole('heading', { name: 'Erster Beitrag ohne Konto', level: 1 })).toBeVisible();
    await expect(page.getByText('Von Alex')).toBeVisible();
    stand.slug = new URL(page.url()).pathname.replace('/blog/', '');
    assert.equal(stand.slug, 'erster-beitrag-ohne-konto');
    stand.post = (await api(z.stack, 'GET', `/api/posts/${stand.slug}`)).daten;

    // der Token liegt im Browser, der Name wird für den nächsten Beitrag vorgeschlagen
    const gespeichert = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
    assert.match(gespeichert[`wg-edit-token:${stand.post.id}`], /^[A-Za-z0-9_-]{43}$/);
    assert.equal(gespeichert['wg-autorname'], 'Alex');
    stand.token = gespeichert[`wg-edit-token:${stand.post.id}`];
    await page.goto('/editor');
    await expect.poll(async () => (await page.getByLabel('Dein Name').inputValue()) === 'Alex', 'Name vorbelegt');

    // sofort auch für Gäste sichtbar
    const gast = await neueSeite(z.browser, z.stack);
    await gast.goto('/blog');
    await expect(gast.getByRole('heading', { name: 'Erster Beitrag ohne Konto', level: 2 })).toBeVisible();
    await gast.goto('/');
    await expect(gast.getByRole('region', { name: 'Neu im Blog' })).toContainText('von Alex');
    await gast.context().close();
    await page.context().close();
  });

  test('derselbe Browser darf bearbeiten und löschen (Token)', async () => {
    const page = await neueSeite(z.browser, z.stack);
    const t = await beitragSchreiben(page, { name: 'Robin', titel: 'Wird bearbeitet', text: 'Alter Text.' });
    assert.ok(t.token);
    await expect(page.getByRole('link', { name: 'Bearbeiten' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Löschen' })).toBeVisible();

    await page.getByRole('link', { name: 'Bearbeiten' }).click();
    await expect(page).toHaveURL(`/editor/${t.slug}`);
    await expect.poll(async () => (await page.getByLabel('Titel').inputValue()) === 'Wird bearbeitet', 'Formular vorbelegt');
    assert.equal(await page.getByLabel('Dein Name').inputValue(), 'Robin');
    await page.getByLabel('Text (Markdown)').fill('Neuer Text.');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page).toHaveURL(`/blog/${t.slug}`);
    await expect(page.getByText('Neuer Text.')).toBeVisible();

    await page.getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Ja, löschen' }).click();
    await expect(page).toHaveURL('/blog');
    assert.equal((await api(z.stack, 'GET', `/api/posts/${t.slug}`)).status, 404);
    // der Token ist aus dem Browser entfernt
    assert.equal(await page.evaluate((id) => localStorage.getItem(`wg-edit-token:${id}`), t.id), null);
    assert.deepEqual(page.probleme, []);
    await page.context().close();
  });

  test('anderer Browser: keine Buttons, Editor-Link verweigert, Token fehlt', async () => {
    const fremd = await neueSeite(z.browser, z.stack);
    await fremd.goto(`/blog/${stand.slug}`);
    await expect(fremd.getByRole('heading', { name: 'Erster Beitrag ohne Konto', level: 1 })).toBeVisible();
    await expect(fremd.getByRole('main').getByRole('link', { name: 'Bearbeiten' })).toHaveCount(0);
    await expect(fremd.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
    await expect(fremd.getByText('Bearbeitungslink für ein anderes Gerät')).toHaveCount(0);

    await fremd.goto(`/editor/${stand.slug}`);
    await expect(fremd.getByRole('heading', { name: 'Hier kannst Du nichts ändern' })).toBeVisible();
    await expect(fremd.getByLabel('Titel')).toHaveCount(0);
    await fremd.context().close();
  });

  test('Bearbeitungslink: Token wird gespeichert und aus der Adresszeile entfernt', async () => {
    const neu = await neueSeite(z.browser, z.stack);
    await neu.goto(`/beitrag/${stand.slug}#bearbeiten=${stand.token}`);
    await expect(neu.getByRole('heading', { name: 'Erster Beitrag ohne Konto', level: 1 })).toBeVisible();
    await expect(neu.getByRole('link', { name: 'Bearbeiten' })).toBeVisible();
    await expect(neu).toHaveURL(`/beitrag/${stand.slug}`); // ohne #bearbeiten=…
    assert.equal(await neu.evaluate(() => location.hash), '');
    await neu.reload();
    await expect(neu.getByRole('link', { name: 'Bearbeiten' })).toBeVisible(); // aus dem localStorage

    // Bearbeitungslink zum Weitergeben auf ein anderes Gerät
    await neu.getByText('Bearbeitungslink für ein anderes Gerät').click();
    await expect(neu.locator('.bearbeitungslink code')).toContainText(`/beitrag/${stand.slug}#bearbeiten=${stand.token}`);

    // ein erfundener Token zeigt Buttons, der Server verweigert aber
    const falsch = await neueSeite(z.browser, z.stack);
    await falsch.goto(`/beitrag/${stand.slug}#bearbeiten=${'x'.repeat(43)}`);
    await falsch.getByRole('button', { name: 'Löschen' }).click();
    await falsch.getByRole('alertdialog').getByRole('button', { name: 'Ja, löschen' }).click();
    await expect(falsch.getByRole('alert')).toContainText('Berechtigung');
    assert.equal((await api(z.stack, 'GET', `/api/posts/${stand.slug}`)).status, 200);
    await falsch.context().close();
    await neu.context().close();
  });

  test('localStorage gesperrt: Hinweis mit Bearbeitungslink, der in einem anderen Browser funktioniert', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.context().addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('gesperrt', 'SecurityError'); } });
    });
    await page.goto('/editor');
    await page.getByLabel('Dein Name').fill('Sam');
    await page.getByLabel('Titel').fill('Ohne Speicher');
    await page.getByLabel('Text (Markdown)').fill('Der Browser merkt sich nichts.');
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(page.getByRole('heading', { name: 'Veröffentlicht', level: 1 })).toBeVisible();
    await expect(page.getByText('kann sich den Bearbeitungslink nicht merken')).toBeVisible();
    const link = (await page.locator('.bearbeitungslink code').textContent()).trim();
    assert.match(link, /\/beitrag\/ohne-speicher#bearbeiten=[A-Za-z0-9_-]{43}$/);
    assert.deepEqual(page.probleme, []);

    const anderer = await neueSeite(z.browser, z.stack);
    await anderer.goto(new URL(link).pathname + new URL(link).hash);
    await expect(anderer.getByRole('link', { name: 'Bearbeiten' })).toBeVisible();
    await anderer.context().close();
    await page.context().close();
  });

  test('API-Gegenprobe: ohne oder mit falschem Token 403, mit richtigem erlaubt', async () => {
    const p = await beitragAnlegen(z.stack, { authorName: 'Ben', title: 'Gegenprobe', body: 'Original.' });
    assert.match(p.editToken, /^[A-Za-z0-9_-]{43}$/);
    const daten = { authorName: 'Ben', title: 'Gegenprobe', body: 'Geändert.', tags: [] };

    assert.equal((await api(z.stack, 'PUT', `/api/posts/${p.id}`, { json: daten })).status, 403);
    assert.equal((await api(z.stack, 'DELETE', `/api/posts/${p.id}`)).status, 403);
    assert.equal((await api(z.stack, 'PUT', `/api/posts/${p.id}`, { token: 'falsch', json: daten })).status, 403);
    assert.equal((await api(z.stack, 'DELETE', `/api/posts/${p.id}`, { token: 'falsch' })).status, 403);
    assert.equal((await api(z.stack, 'PUT', '/api/posts/99999', { token: p.editToken, json: daten })).status, 404);
    assert.equal((await api(z.stack, 'GET', `/api/posts/${p.slug}`)).daten.body, 'Original.');
    // Antworten verraten weder Token noch Hash
    const get = await fetch(`${z.stack.baseUrl}/api/posts/${p.slug}`);
    assert.ok(!(await get.text()).includes(p.editToken));

    assert.equal((await api(z.stack, 'PUT', `/api/posts/${p.id}`, { token: p.editToken, json: daten })).status, 200);
    assert.equal((await api(z.stack, 'DELETE', `/api/posts/${p.id}`, { token: p.editToken })).status, 204);
    // Schreiben ohne Anmeldung ist erlaubt, das Konto-Konzept ist weg
    assert.equal((await api(z.stack, 'GET', '/api/my/posts')).status, 404);
  });
});
