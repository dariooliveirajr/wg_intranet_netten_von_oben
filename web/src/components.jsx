import { Link } from './router.jsx';
import { baueQuery } from './lib/routes.js';
import { fokusPosition, formatDatum, isoTag, seitenListe } from './lib/format.js';
import { anzahl, t } from './lib/i18n.js';

export function Laden({ text = t('Lädt …') }) {
  return <p className="zustand zustand--laden" role="status"><span className="zustand__punkte" aria-hidden="true" />{text}</p>;
}

export function FehlerBox({ fehler, erneut }) {
  return (
    <div className="zustand zustand--fehler" role="alert">
      <p><strong>{t('Das hat nicht geklappt.')}</strong> {fehler?.message || String(fehler || t('Unbekannter Fehler'))}</p>
      {erneut && <button type="button" className="btn btn--sekundaer" onClick={erneut}>{t('Nochmal versuchen')}</button>}
    </div>
  );
}

export function Leer({ titel, children }) {
  return (
    <div className="zustand zustand--leer karte karte--gerade">
      <h2 className="karte__titel">{titel}</h2>
      {children}
    </div>
  );
}

/** Meldungen für Screenreader: Region bleibt im DOM, nur der Inhalt wechselt. */
export function Meldung({ art = 'info', children }) {
  return (
    <div className={`meldung meldung--${art}`} role={art === 'fehler' ? 'alert' : 'status'} aria-live={art === 'fehler' ? 'assertive' : 'polite'}>
      {children}
    </div>
  );
}

export function Tags({ tags, mitLink = true }) {
  if (!tags?.length) return null;
  return (
    <ul className="tag-liste" aria-label="Tags">
      {tags.map((t) => (
        <li key={t}>{mitLink ? <Link className="tag" to={`/blog${baueQuery({ tag: t })}`}>#{t}</Link> : <span className="tag">#{t}</span>}</li>
      ))}
    </ul>
  );
}

export function Datum({ wert }) {
  const text = formatDatum(wert);
  return text ? <time dateTime={isoTag(wert)}>{text}</time> : null;
}

export function PostKarte({ post, ebene = 3 }) {
  const H = `h${ebene}`;
  return (
    <article className="karte post-karte">
      {post.coverImage && <img className="post-karte__bild" src={post.coverImage} alt="" loading="lazy" style={{ objectPosition: fokusPosition(post.coverFocus) }} />}
      <H className="karte__titel"><Link to={`/blog/${encodeURIComponent(post.slug)}`}>{post.title}</Link></H>
      <p className="karte__meta">
        <Datum wert={post.createdAt} />{post.author ? <> · {t('von {name}', { name: post.author })}</> : null}
        {post.commentCount > 0 && <> · {anzahl(post.commentCount, '{n} Kommentar', '{n} Kommentare')}</>}
      </p>
      {post.excerpt && <p>{post.excerpt}</p>}
      <Tags tags={post.tags} />
    </article>
  );
}

export function Paginierung({ seite, gesamt, basis }) {
  if (gesamt <= 1) return null;
  const href = (n) => `/blog${baueQuery({ ...basis, page: n > 1 ? n : '' })}`;
  return (
    <nav className="paginierung" aria-label={t('Seiten')}>
      {seite > 1
        ? <Link className="btn btn--sekundaer" to={href(seite - 1)} rel="prev">{t('← Neuer')}</Link>
        : <span className="btn btn--sekundaer" aria-disabled="true">{t('← Neuer')}</span>}
      <ul className="paginierung__liste">
        {seitenListe(seite, gesamt).map((n, i) => (
          <li key={i}>
            {n === '…' ? <span aria-hidden="true">…</span>
              : <Link className="paginierung__nr" to={href(n)} {...(n === seite ? { 'aria-current': 'page' } : {})} aria-label={t('Seite {n}', { n })}>{n}</Link>}
          </li>
        ))}
      </ul>
      {seite < gesamt
        ? <Link className="btn btn--sekundaer" to={href(seite + 1)} rel="next">{t('Älter →')}</Link>
        : <span className="btn btn--sekundaer" aria-disabled="true">{t('Älter →')}</span>}
    </nav>
  );
}
