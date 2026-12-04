// Vorschläge (ADR 0011): vorschlagen, abstimmen aus zwei Browsern, diskutieren, Status setzen, Moderation.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { DESKTOP, HANDY, SCREENSHOTS, api, moderationAnmelden, neueSeite, rahmen } from './helpers.js';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const hauptnav = (page) => page.getByRole('navigation', { name: 'Hauptnavigation' });
const stimmKnopf = (page, titel) => page.getByRole('button', { name: new RegExp(`„${titel}“`) });

describe('Vorschläge', () => {
  const z = rahmen({ before, after });
  const stand = {};

  test('vorschlagen ohne Konto: eigene Stimme zählt, Liste nach Stimmen sortiert', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/');
    await hauptnav(page).getByRole('link', { name: 'Vorschläge' }).click();
    await expect(page).toHaveURL('/vorschlaege');
    await expect(page.getByRole('heading', { name: 'Noch keine Vorschläge' })).toBeVisible();

    await page.getByRole('link', { name: 'Vorschlag machen' }).first().click();
    await expect(page).toHaveURL('/vorschlaege/neu');
    await page.getByLabel('Titel').fill('Putzplan im Intranet');
    await page.getByRole('button', { name: 'Vorschlag einreichen' }).click();
    await expect(page.getByRole('alert')).toContainText('wie Du heißt');
    await page.getByLabel('Dein Name').fill('Alex');
    await page.getByLabel(/Beschreibung/).fill('Wer ist **diese Woche** dran?');
    await page.getByRole('button', { name: 'Vorschlag einreichen' }).click();

    await expect(page.getByRole('heading', { name: /Putzplan im Intranet/, level: 1 })).toBeVisible();
    await expect(page.getByText('diese Woche', { exact: true })).toBeVisible();
    stand.id = Number(new URL(page.url()).pathname.split('/').pop());
    await expect(stimmKnopf(page, 'Putzplan im Intranet')).toHaveAttribute('aria-pressed', 'true');
    await expect(stimmKnopf(page, 'Putzplan im Intranet')).toContainText('1');
    stand.autorSeite = page;
    assert.deepEqual(page.probleme, []);
  });

  test('anderer Browser stimmt ab und nimmt die Stimme zurück; Stimme bleibt nach Reload', async () => {
    await api(z.stack, 'POST', '/api/suggestions', { json: { authorName: 'Bo', title: 'Mehr Pflanzen' } });
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/vorschlaege');
    const zeilen = page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 2 }) });
    await expect(zeilen).toHaveCount(2);

    const knopf = stimmKnopf(page, 'Mehr Pflanzen');
    await expect(knopf).toHaveAttribute('aria-pressed', 'false');
    await knopf.click();
    await expect(knopf).toHaveAttribute('aria-pressed', 'true');
    await expect(knopf).toContainText('1');
    await page.reload();
    await expect(stimmKnopf(page, 'Mehr Pflanzen')).toHaveAttribute('aria-pressed', 'true');

    // Zweite Stimme für den Putzplan: er steht danach oben.
    await stimmKnopf(page, 'Putzplan im Intranet').click();
    await expect(stimmKnopf(page, 'Putzplan im Intranet')).toContainText('2');
    await page.reload();
    await expect(page.getByRole('heading', { level: 2 }).first()).toContainText('Putzplan im Intranet');

    await stimmKnopf(page, 'Mehr Pflanzen').click();
    await expect(stimmKnopf(page, 'Mehr Pflanzen')).toHaveAttribute('aria-pressed', 'false');
    const r = await api(z.stack, 'GET', '/api/suggestions');
    assert.deepEqual(r.daten.suggestions.map((s) => [s.title, s.votes]), [['Putzplan im Intranet', 2], ['Mehr Pflanzen', 0]]);

    // Diskutieren: kein Bearbeiten für Fremde, aber kommentieren und den eigenen Kommentar löschen.
    await page.getByRole('link', { name: 'Putzplan im Intranet', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Bearbeiten' })).toHaveCount(0);
    await page.getByLabel('Dein Name').fill('Bo');
    await page.getByLabel('Kommentar').fill('Gute Idee, mit *Erinnerung*!');
    await page.getByRole('button', { name: 'Kommentieren' }).click();
    const kommentar = page.getByRole('listitem').filter({ hasText: 'Gute Idee' });
    await expect(kommentar).toBeVisible();
    await expect(kommentar.getByRole('button', { name: 'Löschen' })).toBeVisible();
    await page.getByLabel('Kommentar').fill('Zweiter Gedanke');
    await page.getByRole('button', { name: 'Kommentieren' }).click();
    await page.getByRole('listitem').filter({ hasText: 'Zweiter Gedanke' }).getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByText('Zweiter Gedanke')).toHaveCount(0);
    assert.deepEqual(page.probleme, []);
    await page.context().close();
  });

  test('Autor:in setzt den Status; geschlossene Vorschläge wandern in den Reiter „Geschlossen“', async () => {
    const page = stand.autorSeite;
    await page.reload();
    await expect(page.getByText('Gute Idee')).toBeVisible();
    // Fremden Kommentar darf die Autorin des Vorschlags nicht löschen.
    await expect(page.getByRole('listitem').filter({ hasText: 'Gute Idee' }).getByRole('button', { name: 'Löschen' })).toHaveCount(0);

    await page.getByLabel('Status').selectOption('erledigt');
    await page.getByRole('button', { name: 'Status setzen' }).click();
    await expect(page.getByText(/hat den Status auf\s*Erledigt\s*gesetzt/)).toBeVisible();

    await page.getByRole('link', { name: '← Alle Vorschläge' }).click();
    const reiter = page.getByRole('navigation', { name: 'Status der Vorschläge' });
    await expect(reiter.getByRole('link', { name: /Offen/ })).toContainText('1');
    await expect(page.getByRole('link', { name: 'Putzplan im Intranet', exact: true })).toHaveCount(0);
    await reiter.getByRole('link', { name: /Geschlossen/ }).click();
    await expect(page).toHaveURL('/vorschlaege?zustand=geschlossen');
    await expect(page.getByRole('link', { name: 'Putzplan im Intranet', exact: true })).toBeVisible();

    // Bearbeiten
    await page.getByRole('link', { name: 'Putzplan im Intranet', exact: true }).click();
    await page.getByRole('button', { name: 'Bearbeiten' }).click();
    await page.getByLabel('Titel').fill('Putzplan als App');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('heading', { name: /Putzplan als App/, level: 1 })).toBeVisible();
    assert.deepEqual(page.probleme, []);
  });

  test('Screenshots', async () => {
    mkdirSync(SCREENSHOTS, { recursive: true });
    for (const [name, viewport] of [['desktop', DESKTOP], ['handy', HANDY]]) {
      const page = await neueSeite(z.browser, z.stack, { viewport });
      await page.goto('/vorschlaege?zustand=alle');
      await expect(page.getByRole('link', { name: 'Mehr Pflanzen', exact: true })).toBeVisible();
      await page.screenshot({ path: join(SCREENSHOTS, `vorschlaege-liste-${name}.png`), fullPage: true });
      await page.goto(`/vorschlaege/${stand.id}`);
      await expect(page.getByText('Gute Idee')).toBeVisible();
      await page.screenshot({ path: join(SCREENSHOTS, `vorschlaege-detail-${name}.png`), fullPage: true });
      await page.context().close();
    }
  });

  test('Moderation löscht fremde Vorschläge', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/vorschlaege');
    await moderationAnmelden(page);
    await expect(page.getByText('Moderation ist aktiv')).toBeVisible();
    await page.getByRole('link', { name: 'Mehr Pflanzen', exact: true }).click();
    await page.getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('button', { name: 'Ja, löschen' }).click();
    await expect(page).toHaveURL('/vorschlaege');
    await expect(page.getByRole('link', { name: 'Mehr Pflanzen', exact: true })).toHaveCount(0);
    assert.deepEqual(page.probleme, []);
    await page.context().close();
  });
});
