#!/usr/bin/env node
// Legt einen Nutzer an oder setzt sein Passwort neu.
// Aufruf: npm run user:add -- <name>   (Passwort per Eingabe oder Umgebungsvariable WG_PASSWORD)
import { resolve } from 'node:path';
import { openDb } from '../server/db.js';
import { upsertUser, validatePassword, validateUserName } from '../server/auth.js';

function readHidden(prompt) {
  return new Promise((resolvePromise, reject) => {
    const { stdin, stderr } = process;
    stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stderr.write('\n');
          return resolvePromise(value);
        }
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          stderr.write('\n');
          return reject(new Error('Abgebrochen.'));
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

async function main() {
  const name = process.argv[2];
  if (!name) throw new Error('Aufruf: npm run user:add -- <name>');
  const nameError = validateUserName(name);
  if (nameError) throw new Error(nameError);

  let password = process.env.WG_PASSWORD;
  if (password === undefined) {
    if (!process.stdin.isTTY) {
      throw new Error('Kein Terminal: Bitte das Passwort in WG_PASSWORD übergeben.');
    }
    password = await readHidden('Passwort (mind. 10 Zeichen): ');
    const again = await readHidden('Passwort wiederholen: ');
    if (password !== again) throw new Error('Die Passwörter stimmen nicht überein.');
  }
  const pwError = validatePassword(password);
  if (pwError) throw new Error(pwError);

  const dataDir = resolve(process.env.DATA_DIR || './data');
  const db = openDb(dataDir);
  const result = upsertUser(db, name, password);
  db.close();
  console.log(result === 'created' ? `Nutzer „${name.trim()}“ angelegt.` : `Passwort von „${name.trim()}“ aktualisiert.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
