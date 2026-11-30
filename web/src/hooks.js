import { useCallback, useEffect, useState } from 'react';

/** Lädt Daten asynchron: { daten, fehler, laedt, neuLaden }. */
export function useLaden(fn, abhaengig) {
  const [zustand, setZustand] = useState({ daten: undefined, fehler: null, laedt: true });
  const [zaehler, setZaehler] = useState(0);
  useEffect(() => {
    let aktiv = true;
    setZustand((z) => ({ ...z, fehler: null, laedt: true }));
    Promise.resolve().then(fn).then(
      (daten) => aktiv && setZustand({ daten, fehler: null, laedt: false }),
      (fehler) => aktiv && setZustand({ daten: undefined, fehler, laedt: false }),
    );
    return () => { aktiv = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...abhaengig, zaehler]);
  const neuLaden = useCallback(() => setZaehler((z) => z + 1), []);
  return { ...zustand, neuLaden };
}

const BASIS = 'Die Netten von Oben';
/** Setzt den Dokumenttitel (nur im Browser). */
export function useTitel(titel) {
  useEffect(() => {
    document.title = titel ? `${titel} – ${BASIS}` : BASIS;
  }, [titel]);
}
