// Szenario 5: Rechte zwischen zwei Personen, API-Gegenprobe.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { anmelden, api, apiAnmelden, beitragAnlegen, neueSeite, rahmen } from './helpers.js';

describe('Rechte', () => {
  const z = rahmen({ before, after });
  const stand = {};

  before(async () => {
    stand.cookieA = await apiAnmelden(z.stack, z.stack.a);
    stand.cookieB = await apiAnmelden(z.stack, z.stack.b);
    stand.post = await beitragAnlegen(z.stack, stand.cookieA, { title: 'Alex schreibt', body: 'Nur Alex darf das ändern.', published: true });
    stand.entwurf = await beitragAnlegen(z.stack, stand.cookieA, { title: 'Geheimer Entwurf', body: 'Noch nicht fertig.', published: false });
  });

  test('Autor:in sieht Bearbeiten und Löschen am eigenen Beitrag', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await anmelden(page, z.stack.a);
    await page.goto(`/blog/${stand.post.slug}`);
    await expect(page.getByRole('link', { name: 'Bearbeiten' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Löschen' })).toBeVisible();
    await page.context().close();
  });

  test('zweite Person sieht den Beitrag ohne Bearbeiten und Löschen', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await anmelden(page, z.stack.b);
    await page.goto(`/blog/${stand.post.slug}`);
    await expect(page.getByRole('heading', { name: 'Alex schreibt', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /Abmelden/ })).toBeVisible(); // Anmeldung ist geladen
    await expect(page.getByRole('link', { name: 'Bearbeiten' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Löschen' })).toHaveCount(0);

    // fremder Entwurf: 404 auch für angemeldete Personen
    await page.goto(`/blog/${stand.entwurf.slug}`);
    await expect(page.getByRole('heading', { name: 'Hier ist nichts', level: 1 })).toBeVisible();

    // in „Meine Beiträge“ taucht nichts Fremdes auf
    await page.goto('/meine-beitraege');
    await expect(page.getByRole('heading', { name: 'Noch nichts geschrieben' })).toBeVisible();
    await page.context().close();
  });

  test('direkter Aufruf der Bearbeiten-Seite eines fremden Beitrags scheitert', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await anmelden(page, z.stack.b);
    await page.goto(`/editor/${stand.post.id}`);
    await expect(page.getByRole('alert')).toContainText('findest Du nicht unter Deinen Beiträgen');
    await expect(page.getByLabel('Titel')).toHaveCount(0);
    await expect(page.getByText('Nur Alex darf das ändern.')).toHaveCount(0);
    await page.context().close();
  });

  test('API-Gegenprobe: 401 ohne Sitzung, 403 für Fremde, 404 für Unbekanntes', async () => {
    const daten = { title: 'Geändert', body: 'Übernommen?', tags: [], published: true };
    const id = stand.post.id;

    assert.equal((await api(z.stack, 'POST', '/api/posts', { json: daten })).status, 401);
    assert.equal((await api(z.stack, 'PUT', `/api/posts/${id}`, { json: daten })).status, 401);
    assert.equal((await api(z.stack, 'DELETE', `/api/posts/${id}`)).status, 401);
    assert.equal((await api(z.stack, 'POST', '/api/uploads', { roh: Buffer.from([1]), typ: 'image/png' })).status, 401);

    assert.equal((await api(z.stack, 'PUT', `/api/posts/${id}`, { cookie: stand.cookieB, json: daten })).status, 403);
    assert.equal((await api(z.stack, 'DELETE', `/api/posts/${id}`, { cookie: stand.cookieB })).status, 403);
    assert.equal((await api(z.stack, 'PUT', `/api/posts/${stand.entwurf.id}`, { cookie: stand.cookieB, json: daten })).status, 403);
    assert.equal((await api(z.stack, 'PUT', '/api/posts/99999', { cookie: stand.cookieB, json: daten })).status, 404);
    assert.equal((await api(z.stack, 'GET', `/api/posts/${stand.entwurf.slug}`, { cookie: stand.cookieB })).status, 404);
    assert.equal((await api(z.stack, 'GET', `/api/posts/${stand.entwurf.slug}`)).status, 404);
    assert.equal((await api(z.stack, 'GET', `/api/posts/${stand.entwurf.slug}`, { cookie: stand.cookieA })).status, 200);

    // der Beitrag ist unverändert
    const r = await api(z.stack, 'GET', `/api/posts/${stand.post.slug}`);
    assert.equal(r.status, 200);
    assert.equal(r.daten.title, 'Alex schreibt');
    assert.equal(r.daten.body, 'Nur Alex darf das ändern.');

    // die Person selbst darf
    assert.equal((await api(z.stack, 'PUT', `/api/posts/${id}`, { cookie: stand.cookieA, json: { ...daten, title: 'Alex schreibt' } })).status, 200);
  });
});
