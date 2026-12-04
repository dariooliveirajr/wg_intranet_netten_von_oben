// Nur-Lese-Build? esbuild setzt __WG_READONLY__ (scripts/build.mjs --readonly); in Tests ist es nicht definiert.
/* global __WG_READONLY__ */
export const NUR_LESEN = typeof __WG_READONLY__ !== 'undefined' && __WG_READONLY__ === true;
