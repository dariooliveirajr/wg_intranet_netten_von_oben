// Easter Eggs: Konami-Code, geheime Wörter, fünfmal aufs Logo klicken. Alles harmlos und abschaltbar per Neuladen.
import { useEffect, useRef, useState } from 'react';
import { GEHEIMWOERTER, KONAMI, KONAMI_TEXT, LOGO_KLICKS, LOGO_TEXT, folgenErkenner, klickZaehler } from './lib/spass.js';
import { t } from './lib/i18n.js';

const MATCHA_MS = 12_000;
const ANZEIGE_MS = 6_000;

function istEingabe(el) {
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
}

export function EasterEggs() {
  const [text, setText] = useState('');
  const timer = useRef({});

  useEffect(() => {
    const zeige = (t) => {
      setText(t);
      clearTimeout(timer.current.text);
      timer.current.text = setTimeout(() => setText(''), ANZEIGE_MS);
    };
    const matcha = () => {
      document.documentElement.classList.add('matcha-modus');
      clearTimeout(timer.current.matcha);
      timer.current.matcha = setTimeout(() => document.documentElement.classList.remove('matcha-modus'), MATCHA_MS);
    };
    const erkenner = folgenErkenner({ konami: KONAMI, ...Object.fromEntries(Object.keys(GEHEIMWOERTER).map((w) => [w, w])) });
    const logo = klickZaehler(LOGO_KLICKS);

    const beiTaste = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || istEingabe(e.target)) return;
      const treffer = erkenner.taste(e.key);
      if (!treffer) return;
      if (treffer === 'konami') { zeige(t(KONAMI_TEXT)); matcha(); return; }
      const ei = GEHEIMWOERTER[treffer];
      zeige(t(ei.text));
      if (ei.modus === 'matcha') matcha();
    };
    const beiKlick = (e) => {
      if (e.target instanceof Element && e.target.closest('.nav__marke') && logo()) zeige(t(LOGO_TEXT));
    };
    window.addEventListener('keydown', beiTaste);
    document.addEventListener('click', beiKlick);
    // Für alle, die gern in die Entwicklertools schauen.
    console.info('%cDu schaust in den Quellcode? Schön!%c\nGebaut mit React, SQLite und viel Hafer-Matcha.\nTipp: Tipp mal „matcha“ (nicht in ein Textfeld).',
      'font: bold 16px sans-serif; color: #5FA9A6', 'font: 12px sans-serif');
    const t = timer.current;
    return () => {
      window.removeEventListener('keydown', beiTaste);
      document.removeEventListener('click', beiKlick);
      clearTimeout(t.text); clearTimeout(t.matcha);
      document.documentElement.classList.remove('matcha-modus');
    };
  }, []);

  return (
    <div className="easter-egg" role="status" aria-live="polite">
      {text && <p className="easter-egg__text sticker sticker--tuerkis">{text}</p>}
    </div>
  );
}
