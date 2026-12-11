// Sprachumschalter (ADR 0015): App hält die Sprache im State, damit ein Wechsel alles neu rendert.
import { createContext, useContext, useEffect } from 'react';
import { t } from './lib/i18n.js';

const SpracheKontext = createContext({ sprache: 'de', wechseln: () => {} });
export const SpracheProvider = SpracheKontext.Provider;
export function useSprache() { return useContext(SpracheKontext); }

/** Setzt <html lang> passend zur Sprache, damit Screenreader richtig vorlesen. */
export function useHtmlLang(sprache) {
  useEffect(() => { document.documentElement.lang = sprache; }, [sprache]);
}

/** Knopf in der Navigation: zeigt die jeweils andere Sprache an. */
export function SprachUmschalter() {
  const { sprache, wechseln } = useSprache();
  const ziel = sprache === 'en' ? 'de' : 'en';
  return (
    <button type="button" className="nav__sprache" lang={ziel} onClick={() => wechseln(ziel)}
      aria-label={ziel === 'en' ? 'Switch to English' : 'Auf Deutsch umschalten'} title={t('Sprache')}>
      {ziel.toUpperCase()}
    </button>
  );
}
