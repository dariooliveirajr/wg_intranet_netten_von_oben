// Minimale Auto-Waiting-Erwartungen (playwright-core bringt kein expect mit).
// Alles wartet per Polling bis zum Timeout, es gibt keine festen Pausen im Test.
import assert from 'node:assert/strict';

const TIMEOUT = 10_000;
const TAKT = 50;

async function warte(fn, beschreibung, timeout = TIMEOUT) {
  const ende = Date.now() + timeout;
  let letzter;
  for (;;) {
    try {
      const r = await fn();
      if (r === true || (r && r.ok === true)) return;
      letzter = r && r.info !== undefined ? r.info : r;
    } catch (e) { letzter = e.message; }
    if (Date.now() > ende) assert.fail(`Zeitüberschreitung: ${beschreibung}. Letzter Wert: ${JSON.stringify(letzter)}`);
    await new Promise((ok) => setTimeout(ok, TAKT));
  }
}

const passt = (ist, soll) => (soll instanceof RegExp ? soll.test(ist) : String(ist).includes(soll));

export function expect(ziel) {
  const istSeite = typeof ziel.goto === 'function';
  return {
    async toBeVisible() { await ziel.waitFor({ state: 'visible', timeout: TIMEOUT }).catch((e) => assert.fail(`Nicht sichtbar: ${ziel}. ${e.message.split('\n')[0]}`)); },
    async toBeHidden() { await ziel.waitFor({ state: 'hidden', timeout: TIMEOUT }).catch((e) => assert.fail(`Noch sichtbar: ${ziel}. ${e.message.split('\n')[0]}`)); },
    async toHaveCount(n) { await warte(async () => { const c = await ziel.count(); return { ok: c === n, info: c }; }, `${ziel} Anzahl ${n}`); },
    async toContainText(text) { await warte(async () => { const t = await ziel.first().textContent(); return { ok: passt(t ?? '', text), info: t }; }, `${ziel} enthält ${text}`); },
    async toHaveAttribute(name, wert) { await warte(async () => { const a = await ziel.getAttribute(name); return { ok: wert instanceof RegExp ? wert.test(a ?? '') : a === wert, info: a }; }, `${ziel} Attribut ${name}=${wert}`); },
    async toBeFocused() { await warte(() => ziel.evaluate((el) => el === document.activeElement), `${ziel} hat Fokus`); },
    async toBeEnabled() { await warte(() => ziel.isEnabled(), `${ziel} aktiv`); },
    async toHaveURL(soll) {
      await warte(() => {
        const u = new URL(ziel.url());
        const s = u.pathname + u.search + u.hash;
        return { ok: soll instanceof RegExp ? soll.test(s) : s === soll, info: s };
      }, `URL ${soll}`);
    },
    async toHaveTitle(soll) {
      assert.ok(istSeite);
      await warte(async () => { const t = await ziel.title(); return { ok: soll instanceof RegExp ? soll.test(t) : t === soll, info: t }; }, `Titel ${soll}`);
    },
  };
}

/** Wartet, bis fn einen wahren Wert liefert. */
expect.poll = (fn, beschreibung = 'Bedingung', timeout) => warte(async () => { const r = await fn(); return { ok: !!r, info: r }; }, beschreibung, timeout);
