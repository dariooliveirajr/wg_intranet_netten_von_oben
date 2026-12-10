// Einstieg für Cloudflare Pages: dort darf ein Worker nur Handler exportieren, keine Konstanten.
// Die Logik und ihre Hilfsfunktionen (für Tests) liegen in lesesperre.js.
export { default } from './lesesperre.js';
