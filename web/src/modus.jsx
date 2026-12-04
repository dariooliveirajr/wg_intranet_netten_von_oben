// Kontext für die Nur-Lese-Ansicht (ADR 0012): Seiten fragen useNurLesen() statt der Build-Konstante,
// damit Tests beide Varianten rendern können.
import { createContext, useContext } from 'react';
import { NUR_LESEN } from './lib/modus.js';

const NurLesenKontext = createContext(NUR_LESEN);
export const NurLesenProvider = NurLesenKontext.Provider;
export function useNurLesen() { return useContext(NurLesenKontext); }
