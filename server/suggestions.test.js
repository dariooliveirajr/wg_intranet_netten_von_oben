import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startInstance } from './testutil.js';

const VOTER_A = 'a'.repeat(32);
const VOTER_B = 'b'.repeat(32);
const voter = (v) => ({ 'x-voter-id': v });
const token = (t) => ({ 'x-edit-token': t });

describe('Vorschläge', () => {
  let t;
  before(async () => (t = await startInstance()));
  after(() => t.close());

  const vorschlag = async (o = {}, headers = voter(VOTER_A)) => {
    const r = await t.req('POST', '/api/suggestions', { body: { authorName: 'Anna', title: 'Putzplan als App', body: 'Bitte **digital**.', ...o }, headers });
    assert.equal(r.status, 201, r.text);
    return r.json;
  };

  test('anlegen ohne Konto: Token einmalig, eigene Stimme zählt sofort', async () => {
    const s = await vorschlag();
    assert.match(s.editToken, /^[A-Za-z0-9_-]{40,}$/);
    assert.equal(s.status, 'offen');
    assert.equal(s.votes, 1);
    assert.equal(s.voted, true);
    assert.deepEqual(s.comments, []);
    const get = await t.req('GET', `/api/suggestions/${s.id}`);
    assert.equal(get.json.editToken, undefined);
    assert.equal(get.json.voted, false); // ohne Stimmkennung
    assert.equal(get.json.body, 'Bitte **digital**.');
    assert.ok(!('edit_token_hash' in get.json));
  });

  test('Validierung: Name, Titel, Länge', async () => {
    for (const body of [{ title: 'x' }, { authorName: 'A', title: '' }, { authorName: 'A', title: 'x'.repeat(121) }, { authorName: 'x'.repeat(41), title: 'x' }]) {
      const r = await t.req('POST', '/api/suggestions', { body });
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.ok(r.json.error);
    }
    const ohneText = await t.req('POST', '/api/suggestions', { body: { authorName: 'A', title: 'Nur Titel' } });
    assert.equal(ohneText.status, 201);
  });

  test('abstimmen: eine Stimme pro Browser, zurücknehmen, idempotent', async () => {
    const s = await vorschlag({ title: 'Mehr Pflanzen' });
    const p = `/api/suggestions/${s.id}/vote`;
    let r = await t.req('PUT', p, { headers: voter(VOTER_B) });
    assert.deepEqual(r.json, { id: s.id, votes: 2, voted: true });
    r = await t.req('PUT', p, { headers: voter(VOTER_B) });
    assert.equal(r.json.votes, 2);
    r = await t.req('DELETE', p, { headers: voter(VOTER_A) });
    assert.deepEqual(r.json, { id: s.id, votes: 1, voted: false });
    r = await t.req('DELETE', p, { headers: voter(VOTER_A) });
    assert.equal(r.json.votes, 1);
    assert.equal((await t.req('PUT', p)).status, 400);
    assert.equal((await t.req('PUT', p, { headers: voter('kurz') })).status, 400);
    assert.equal((await t.req('PUT', '/api/suggestions/99999/vote', { headers: voter(VOTER_A) })).status, 404);
  });

  test('Liste: nach Stimmen sortiert, Reiter offen/geschlossen mit Zählern, Suche', async () => {
    const t2 = await startInstance();
    try {
      const mk = async (title, v) => (await t2.req('POST', '/api/suggestions', { body: { authorName: 'B', title }, headers: voter(v) })).json;
      const a = await mk('Alpha', VOTER_A);
      const b = await mk('Beta', VOTER_A);
      await t2.req('PUT', `/api/suggestions/${b.id}/vote`, { headers: voter(VOTER_B) });
      const c = await mk('Gamma', VOTER_A);
      await t2.req('PUT', `/api/suggestions/${c.id}/status`, { body: { status: 'erledigt' }, headers: token(c.editToken) });

      let r = await t2.req('GET', '/api/suggestions', { headers: voter(VOTER_B) });
      assert.deepEqual(r.json.suggestions.map((s) => s.title), ['Beta', 'Alpha']);
      assert.deepEqual(r.json.counts, { offen: 2, geschlossen: 1, alle: 3 });
      assert.equal(r.json.suggestions[0].voted, true);
      assert.equal(r.json.suggestions[1].voted, false);
      assert.equal(r.json.suggestions[0].body, undefined);

      r = await t2.req('GET', '/api/suggestions?zustand=geschlossen');
      assert.deepEqual(r.json.suggestions.map((s) => s.title), ['Gamma']);
      r = await t2.req('GET', '/api/suggestions?zustand=alle&sort=neu');
      assert.deepEqual(r.json.suggestions.map((s) => s.title), ['Gamma', 'Beta', 'Alpha']);
      r = await t2.req('GET', '/api/suggestions?zustand=alle&q=amm');
      assert.deepEqual(r.json.suggestions.map((s) => s.title), ['Gamma']);
      assert.deepEqual(r.json.counts, { offen: 0, geschlossen: 1, alle: 1 });

      await t2.req('POST', `/api/suggestions/${a.id}/comments`, { body: { authorName: 'C', body: 'Ja!' } });
      r = await t2.req('GET', '/api/suggestions?sort=diskutiert');
      assert.equal(r.json.suggestions[0].title, 'Alpha');
      assert.equal(r.json.suggestions[0].commentCount, 1);
      r = await t2.req('GET', '/api/suggestions?sort=quatsch&zustand=quatsch');
      assert.equal(r.json.sort, 'beliebt');
      assert.equal(r.json.zustand, 'offen');
    } finally {
      await t2.close();
    }
  });

  test('Diskussion: kommentieren, eigenen Kommentar löschen, fremden nicht', async () => {
    const s = await vorschlag({ title: 'Grillabend' });
    const p = `/api/suggestions/${s.id}/comments`;
    const k = await t.req('POST', p, { body: { authorName: 'Ben', body: 'Bin dabei <script>' } });
    assert.equal(k.status, 201);
    assert.equal(k.json.author, 'Ben');
    assert.equal(k.json.kind, 'kommentar');
    assert.ok(k.json.editToken);
    assert.equal((await t.req('POST', p, { body: { authorName: 'Ben', body: '   ' } })).status, 400);
    assert.equal((await t.req('POST', p, { body: { authorName: '', body: 'x' } })).status, 400);
    assert.equal((await t.req('POST', '/api/suggestions/99999/comments', { body: { authorName: 'x', body: 'x' } })).status, 404);

    const d = await t.req('GET', `/api/suggestions/${s.id}`);
    assert.equal(d.json.comments.length, 1);
    assert.equal(d.json.comments[0].body, 'Bin dabei <script>');
    assert.equal(d.json.commentCount, 1);

    assert.equal((await t.req('DELETE', `${p}/${k.json.id}`)).status, 403);
    assert.equal((await t.req('DELETE', `${p}/${k.json.id}`, { headers: token(s.editToken) })).status, 403);
    assert.equal((await t.req('DELETE', `${p}/${k.json.id}`, { headers: token(k.json.editToken) })).status, 204);
    assert.equal((await t.req('DELETE', `${p}/${k.json.id}`, { headers: token(k.json.editToken) })).status, 404);
  });

  test('Status: nur Autor:in oder Moderation, erscheint in der Diskussion', async () => {
    const s = await vorschlag({ title: 'Fahrradkeller aufräumen' });
    const p = `/api/suggestions/${s.id}/status`;
    assert.equal((await t.req('PUT', p, { body: { status: 'geplant' } })).status, 403);
    assert.equal((await t.req('PUT', p, { body: { status: 'quatsch' }, headers: token(s.editToken) })).status, 400);
    let r = await t.req('PUT', p, { body: { status: 'geplant' }, headers: token(s.editToken) });
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'geplant');
    assert.deepEqual(r.json.comments.map((c) => [c.kind, c.author, c.body]), [['status', 'Anna', 'geplant']]);
    r = await t.req('PUT', p, { body: { status: 'geplant' }, headers: token(s.editToken) });
    assert.equal(r.json.comments.length, 1); // gleicher Status: kein neuer Eintrag

    const { cookie } = await t.login();
    r = await t.req('PUT', p, { body: { status: 'abgelehnt' }, cookie });
    assert.equal(r.json.status, 'abgelehnt');
    assert.equal(r.json.comments[1].author, 'Moderation');
    assert.equal(r.json.commentCount, 0); // Status-Einträge zählen nicht als Kommentar

    // Status-Einträge darf nur die Moderation entfernen.
    const sid = r.json.comments[0].id;
    assert.equal((await t.req('DELETE', `/api/suggestions/${s.id}/comments/${sid}`, { headers: token(s.editToken) })).status, 403);
    assert.equal((await t.req('DELETE', `/api/suggestions/${s.id}/comments/${sid}`, { cookie })).status, 204);
  });

  test('bearbeiten und löschen: Token oder Moderation; Löschen entfernt Stimmen und Kommentare', async () => {
    const s = await vorschlag({ title: 'Alt' });
    const p = `/api/suggestions/${s.id}`;
    const neu = { authorName: 'Anna', title: 'Neu', body: 'Neuer Text' };
    assert.equal((await t.req('PUT', p, { body: neu })).status, 403);
    assert.equal((await t.req('PUT', p, { body: neu, headers: token('x'.repeat(43)) })).status, 403);
    const r = await t.req('PUT', p, { body: neu, headers: token(s.editToken) });
    assert.equal(r.json.title, 'Neu');
    assert.equal(r.json.votes, 1);

    await t.req('POST', `${p}/comments`, { body: { authorName: 'X', body: 'y' } });
    assert.equal((await t.req('DELETE', p)).status, 403);
    const { cookie } = await t.login();
    assert.equal((await t.req('DELETE', p, { cookie })).status, 204);
    assert.equal((await t.req('GET', p)).status, 404);
    assert.equal(t.server.db.prepare('SELECT COUNT(*) AS n FROM suggestion_votes WHERE suggestion_id = ?').get(s.id).n, 0);
    assert.equal(t.server.db.prepare('SELECT COUNT(*) AS n FROM suggestion_comments WHERE suggestion_id = ?').get(s.id).n, 0);
  });

  test('ungültige IDs: 404', async () => {
    for (const id of ['abc', '0', '99999']) assert.equal((await t.req('GET', `/api/suggestions/${id}`)).status, 404);
  });
});

describe('Vorschläge: Limits', () => {
  let t;
  before(async () => (t = await startInstance({ app: { postsMaxPerHour: 2, votesMaxPerHour: 2 } })));
  after(() => t.close());

  test('Vorschläge und Kommentare teilen sich das Beitragslimit, Stimmen haben ein eigenes', async () => {
    const s = await t.req('POST', '/api/suggestions', { body: { authorName: 'A', title: 'Eins' } });
    assert.equal(s.status, 201);
    assert.equal((await t.req('POST', `/api/suggestions/${s.json.id}/comments`, { body: { authorName: 'A', body: 'x' } })).status, 201);
    const zuviel = await t.req('POST', '/api/suggestions', { body: { authorName: 'A', title: 'Drei' } });
    assert.equal(zuviel.status, 429);
    assert.ok(zuviel.headers.get('retry-after'));

    const p = `/api/suggestions/${s.json.id}/vote`;
    assert.equal((await t.req('PUT', p, { headers: voter(VOTER_A) })).status, 200);
    assert.equal((await t.req('DELETE', p, { headers: voter(VOTER_A) })).status, 200);
    assert.equal((await t.req('PUT', p, { headers: voter(VOTER_A) })).status, 429);
  });
});
