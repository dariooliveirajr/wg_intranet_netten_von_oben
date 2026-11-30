// Moderations-Kontext: Ist Moderation eingerichtet, und ist diese Sitzung angemeldet? (ADR 0009)
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const ModerationKontext = createContext(null);

/**
 * `status`: undefined = wird noch geladen, sonst { admin, moderation }.
 * Fällt GET /api/auth/me aus, gilt: keine Moderation, die Seite funktioniert trotzdem.
 */
export function ModerationProvider({ children, startStatus }) {
  const [status, setStatus] = useState(startStatus);

  useEffect(() => {
    if (startStatus !== undefined) return undefined;
    let aktiv = true;
    api.me()
      .then((d) => aktiv && setStatus({ admin: !!d?.admin, moderation: !!d?.moderation }))
      .catch(() => aktiv && setStatus({ admin: false, moderation: false }));
    return () => { aktiv = false; };
  }, [startStatus]);

  const anmelden = useCallback(async (passwort) => {
    await api.login(passwort);
    setStatus({ admin: true, moderation: true });
  }, []);
  const abmelden = useCallback(async () => {
    try { await api.logout(); } finally { setStatus((s) => ({ ...(s || {}), admin: false })); }
  }, []);

  const wert = useMemo(() => ({
    laedt: status === undefined,
    admin: !!status?.admin,
    moderation: !!status?.moderation,
    anmelden,
    abmelden,
  }), [status, anmelden, abmelden]);
  return <ModerationKontext.Provider value={wert}>{children}</ModerationKontext.Provider>;
}

export function useModeration() {
  const k = useContext(ModerationKontext);
  if (!k) throw new Error('useModeration braucht einen ModerationProvider');
  return k;
}
