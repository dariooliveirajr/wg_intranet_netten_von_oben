// Easter Eggs: reine Logik ohne DOM, damit sie testbar ist.

export const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

/** Wörter, die man irgendwo auf der Seite tippen kann (außerhalb von Eingabefeldern). */
export const GEHEIMWOERTER = {
  matcha: { text: 'Matcha-Modus an. Das ist kein Getränk, das ist ein Lifestyle. 🍵', modus: 'matcha' },
  pop: { text: 'Pssst. Das Wort benutzen wir hier nicht. Sag lieber „alternative, nicht-kommerzielle Musik“.' },
  kommerz: { text: 'Kommerz? Hier? Niemals. (Die Pilates-Zehnerkarte zählt nicht.)' },
  vegan: { text: 'Wir versuchen es. Wirklich. Der Käse im Kühlschrank gehört niemandem.' },
};

export const KONAMI_TEXT = 'Konami-Code? Das ist ja voll Mainstream. Na gut, hier ist trotzdem ein Matcha. 🍵';
export const LOGO_TEXT = 'Okay, Du bist cool genug. Willkommen im Underground. 🖤';
export const LOGO_KLICKS = 5;

/**
 * Erkennt Tastenfolgen. `taste(key)` liefert den Namen der vollständig getippten Folge oder null.
 * Buchstaben werden klein verglichen, Sondertasten (ArrowUp …) exakt.
 */
export function folgenErkenner(folgen) {
  const liste = Object.entries(folgen).map(([name, f]) => [name, typeof f === 'string' ? [...f] : f]);
  const laenge = Math.max(...liste.map(([, f]) => f.length));
  let verlauf = [];
  const norm = (k) => (k.length === 1 ? k.toLowerCase() : k);
  return {
    taste(key) {
      verlauf = [...verlauf, norm(String(key))].slice(-laenge);
      for (const [name, f] of liste) {
        if (f.length <= verlauf.length && f.every((k, i) => norm(k) === verlauf[verlauf.length - f.length + i])) {
          verlauf = [];
          return name;
        }
      }
      return null;
    },
  };
}

/** Zählt schnelle Klicks; liefert true beim n-ten Klick innerhalb von `fensterMs`. */
export function klickZaehler(n, fensterMs = 2000) {
  let zeiten = [];
  return (jetzt = Date.now()) => {
    zeiten = [...zeiten.filter((t) => jetzt - t < fensterMs), jetzt];
    if (zeiten.length >= n) { zeiten = []; return true; }
    return false;
  };
}
