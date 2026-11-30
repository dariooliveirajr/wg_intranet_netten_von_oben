// Rendert den Markdown-AST als React-Elemente. Kein dangerouslySetInnerHTML (ADR 0005).
import { Fragment } from 'react';
import { parseMarkdown } from './lib/markdown.js';
import { Link } from './router.jsx';
import { istInternerPfad } from './lib/routes.js';

function Inline({ knoten }) {
  return knoten.map((k, i) => {
    switch (k.typ) {
      case 'text': return <Fragment key={i}>{k.wert}</Fragment>;
      case 'br': return <br key={i} />;
      case 'fett': return <strong key={i}><Inline knoten={k.kinder} /></strong>;
      case 'kursiv': return <em key={i}><Inline knoten={k.kinder} /></em>;
      case 'code': return <code key={i}>{k.wert}</code>;
      case 'bild': return <img key={i} src={k.src} alt={k.alt} loading="lazy" />;
      case 'link':
        if (istInternerPfad(k.href)) return <Link key={i} to={k.href}><Inline knoten={k.kinder} /></Link>;
        return (
          <a key={i} href={k.href} {...(/^https?:/i.test(k.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            <Inline knoten={k.kinder} />
          </a>
        );
      default: return null;
    }
  });
}

function Liste({ liste }) {
  const Tag = liste.geordnet ? 'ol' : 'ul';
  return (
    <Tag {...(liste.geordnet && liste.beginn !== 1 ? { start: liste.beginn } : {})}>
      {liste.punkte.map((p, i) => (
        <li key={i}>
          <Inline knoten={p.kinder} />
          {p.unterlisten.map((u, j) => <Liste key={j} liste={u} />)}
        </li>
      ))}
    </Tag>
  );
}

function Bloecke({ bloecke, versatz }) {
  return bloecke.map((b, i) => {
    switch (b.typ) {
      case 'ueberschrift': {
        const Tag = `h${Math.min(6, b.stufe + versatz)}`;
        return <Tag key={i}><Inline knoten={b.kinder} /></Tag>;
      }
      case 'absatz': return <p key={i}><Inline knoten={b.kinder} /></p>;
      case 'liste': return <Liste key={i} liste={b} />;
      case 'zitat': return <blockquote key={i}><Bloecke bloecke={b.kinder} versatz={versatz} /></blockquote>;
      case 'codeblock': return <pre key={i}><code {...(b.sprache ? { 'data-sprache': b.sprache } : {})}>{b.wert}</code></pre>;
      case 'trenner': return <hr key={i} />;
      default: return null;
    }
  });
}

/**
 * @param text Markdown-Quelltext
 * @param ueberschriftVersatz um wie viele Stufen Überschriften nach unten rutschen
 *   (Standard 1: "#" im Text wird h2, weil der Beitragstitel schon h1 ist)
 */
export function Markdown({ text, ueberschriftVersatz = 1 }) {
  return <Bloecke bloecke={parseMarkdown(text)} versatz={ueberschriftVersatz} />;
}
