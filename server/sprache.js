// Fehlermeldungen auf Englisch (ADR 0015). Der Server schreibt seine Meldungen auf Deutsch; schickt der
// Browser den Header `X-Sprache: en`, übersetzt die Fehlerbehandlung in app.js sie hier, kurz vor dem Senden.
// Unbekannte Meldungen bleiben Deutsch: lieber eine deutsche Meldung als gar keine.

const FEST = {
  'Anfrage abgebrochen.': 'Request aborted.',
  'Bitte das Passwort angeben.': 'Please enter the password.',
  'Das Titelbild muss ein hochgeladenes Bild sein.': 'The cover image must be an uploaded image.',
  'Der Bildausschnitt muss aus zwei ganzen Zahlen von 0 bis 100 bestehen.': 'The image crop must be two whole numbers from 0 to 100.',
  'Der Dateiinhalt passt nicht zum angegebenen Bildtyp.': 'The file content does not match the given image type.',
  'Die Datei ist leer.': 'The file is empty.',
  'Ein Tag darf höchstens 30 Zeichen lang sein.': 'A tag can be at most 30 characters long.',
  'Tags müssen eine Liste aus Texten sein.': 'Tags must be a list of texts.',
  'Ungültiges JSON.': 'Invalid JSON.',
  'Zum Abstimmen fehlt die Stimmkennung des Browsers.': "The browser's voting ID is missing.",
  'Das Passwort ist falsch.': 'The password is wrong.',
  'Dafür fehlt Dir die Berechtigung. Nur die Person, die den Beitrag geschrieben hat, oder die Moderation darf ihn ändern.':
    'You are not allowed to do that. Only the person who wrote the post, or the moderators, can change it.',
  'Das darf nur die Person, die den Kommentar geschrieben hat, oder die Moderation.': 'Only the person who wrote the comment, or the moderators, can do that.',
  'Das darf nur die Person, die den Vorschlag gemacht hat, oder die Moderation.': 'Only the person who made the suggestion, or the moderators, can do that.',
  'Beitrag nicht gefunden.': 'Post not found.',
  'Kommentar nicht gefunden.': 'Comment not found.',
  'Moderation ist hier nicht eingerichtet.': 'Moderation is not set up here.',
  'Nicht gefunden.': 'Not found.',
  'Vorschlag nicht gefunden.': 'Suggestion not found.',
  'Methode nicht erlaubt.': 'Method not allowed.',
  'Die Anfrage ist zu groß.': 'The request is too large.',
  'Content-Type muss application/json sein.': 'Content-Type must be application/json.',
  'Nur JPEG, PNG, WebP und GIF sind erlaubt.': 'Only JPEG, PNG, WebP and GIF are allowed.',
  'Der Speicher für Bilder ist voll. Sag bitte in der WG Bescheid, damit aufgeräumt wird.': 'The storage for images is full. Please tell the flatshare so someone cleans up.',
  'Zu viele Anmeldeversuche. Bitte warte ein paar Minuten.': 'Too many login attempts. Please wait a few minutes.',
  'Du hast gerade sehr viele Beiträge geschrieben. Bitte warte etwas und versuch es später noch einmal.': 'You have just written a lot of posts. Please wait a bit and try again later.',
  'Du hast gerade sehr viele Bilder hochgeladen. Bitte warte etwas und versuch es später noch einmal.': 'You have just uploaded a lot of images. Please wait a bit and try again later.',
  'Du hast gerade sehr oft abgestimmt. Bitte warte etwas und versuch es später noch einmal.': 'You have just voted a lot. Please wait a bit and try again later.',
  'Interner Fehler.': 'Internal error.',
};

const FELDER = {
  'Der Name': 'The name',
  'Der Titel': 'The title',
  'Der Text': 'The text',
  'Die Beschreibung': 'The description',
  'Der Kommentar': 'The comment',
};

const MUSTER = [
  [/^(.+) muss (\d+) bis (\d+) Zeichen lang sein\.$/, (m) => (FELDER[m[1]] ? `${FELDER[m[1]]} must be ${m[2]} to ${m[3]} characters long.` : null)],
  [/^Es sind höchstens (\d+) Tags erlaubt\.$/, (m) => `At most ${m[1]} tags are allowed.`],
  [/^Der Status muss einer von (.+) sein\.$/, (m) => `The status must be one of ${m[1]}.`],
];

/** Fehlermeldung in der gewünschten Sprache; `sprache` kommt aus dem Header X-Sprache. */
export function meldung(text, sprache) {
  if (sprache !== 'en' || typeof text !== 'string') return text;
  if (Object.hasOwn(FEST, text)) return FEST[text];
  for (const [re, fn] of MUSTER) {
    const m = re.exec(text);
    const en = m && fn(m);
    if (en) return en;
  }
  return text;
}

/** Sprache aus dem Header der Anfrage: nur "en" wird erkannt, alles andere ist Deutsch. */
export function spracheDerAnfrage(req) {
  return req.headers['x-sprache'] === 'en' ? 'en' : 'de';
}
