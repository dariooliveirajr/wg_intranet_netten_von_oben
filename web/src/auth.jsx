// Auth-Kontext: me, login, logout.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const AuthKontext = createContext(null);

/** `nutzer`: undefined = wird noch geladen, null = abgemeldet, Objekt = angemeldet. */
export function AuthProvider({ children, startNutzer }) {
  const [nutzer, setNutzer] = useState(startNutzer);

  useEffect(() => {
    if (startNutzer !== undefined) return undefined;
    let aktiv = true;
    api.me().then((d) => aktiv && setNutzer(d?.user ?? null)).catch(() => aktiv && setNutzer(null));
    return () => { aktiv = false; };
  }, [startNutzer]);

  const login = useCallback(async (name, passwort) => {
    const d = await api.login(name, passwort);
    setNutzer(d.user);
    return d.user;
  }, []);
  const logout = useCallback(async () => {
    try { await api.logout(); } finally { setNutzer(null); }
  }, []);

  const wert = useMemo(() => ({ nutzer, laedt: nutzer === undefined, login, logout }), [nutzer, login, logout]);
  return <AuthKontext.Provider value={wert}>{children}</AuthKontext.Provider>;
}

export function useAuth() {
  const k = useContext(AuthKontext);
  if (!k) throw new Error('useAuth braucht einen AuthProvider');
  return k;
}
