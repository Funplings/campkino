import { Button, Chip, useToast } from '@tangible/ui';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { tagLink, useAct, useDetails, useTitle } from '../components';
import { parseCsv } from '../csv';
import { cleanTags, toDate, useStore } from '../store';
import { posterUrl } from '../tmdb';
import type { Film, Log } from '../types';

export function Watched() {
  useTitle('Films watched');
  const { data, film, myTags, importLogs } = useStore();
  const { busy, act } = useAct('The import did not finish. Try again.');
  const { toast } = useToast();
  const file = useRef<HTMLInputElement>(null);

  const tag = useSearchParams()[0].get('tag');
  const tags = myTags();
  // Preserve the poster grid and keep each viewing independently editable.
  const history = new Map<string, Log[]>();
  for (const log of data.logs) {
    if (tag && !log.tags.includes(tag)) continue;
    if (!history.has(log.filmId)) history.set(log.filmId, []);
    history.get(log.filmId)!.push(log);
  }
  const films = [...history.keys()].flatMap(id => film(id) ?? []);

  /** Reads diary.csv, watched.csv or reviews.csv from a Letterboxd export. Ratings are ignored on purpose. */
  const importFile = async (f: File) => {
    const rows = parseCsv(await f.text()).flatMap((r) => {
      const date = r['Watched Date'] || r.Date;
      const year = Number(r.Year);
      return r.Name && year && /^\d{4}-\d\d-\d\d$/.test(date ?? '') ? [{ title: r.Name, year, date, note: r.Review ?? '', tags: cleanTags((r.Tags ?? '').split(',')) }] : [];
    });
    if (!rows.length) {
      toast({ theme: 'danger', title: 'No films found', description: 'Choose diary.csv or watched.csv from your Letterboxd export.' });
      return;
    }
    await act(async () => {
      const added = await importLogs(rows);
      toast({ theme: 'success', title: added ? 'Films added' : 'These films are already here' });
    });
  };

  return (
    <>
      <div className="title-row">
        <h1 className="h1 browse-title">Films watched</h1>
        <Button href="#/log" leftIconName="plus" label="Log a film" />
        <Button variant="outline" leftIconName="upload" label="Import from Letterboxd" loading={busy} onClick={() => file.current?.click()} />
        <input
          ref={file} type="file" accept=".csv,text/csv" hidden aria-label="Letterboxd CSV file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }}
        />
      </div>
      {tags.length > 0 && (
        <nav className="row" aria-label="Tags">
          <Chip as="a" href="#/watched" selected={!tag} aria-current={!tag || undefined}>All</Chip>
          {tags.map((t) => <Chip key={t} as="a" href={tagLink(t)} selected={t === tag} aria-current={t === tag || undefined}>{t}</Chip>)}
        </nav>
      )}
      {films.length === 0 && (tag
        ? <p>No films have the tag “{tag}”.</p>
        : <p>No films yet.</p>)}
      <ul className="poster-grid">{films.map((f) => <Tile key={f.id} film={f} logs={history.get(f.id)!} />)}</ul>
    </>
  );
}

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function Tile({ film: f, logs }: { film: Film; logs: Log[] }) {
  const ref = useRef<HTMLLIElement>(null);
  const [near, setNear] = useState(false);
  // An import can add hundreds of films. We look up a poster only when its place comes near the screen.
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); watch.disconnect(); } }, { rootMargin: '400px' });
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  useDetails(near ? [f.id] : []);
  const name = `${f.title} (${f.year})`;
  return (
    <li ref={ref}>
      <Link to={`/film/${f.id}`} title={name}>
        {f.poster ? <img src={posterUrl(f.poster)} srcSet={`${posterUrl(f.poster, 342)} 2x`} width={185} height={278} alt={name} loading="lazy" /> : name}
      </Link>
      <details className="viewing-history">
        <summary>{logs.length} {logs.length === 1 ? 'viewing' : 'viewings'}</summary>
        {logs.map(log => (
          <div key={log.id} className="stack-xs">
            <time dateTime={log.date}>{dateFormat.format(toDate(log.date))}</time>
            <div className="title-row">
              <span>{log.score ? `${log.score}/10` : 'Unrated'}</span>
              <Link to={`/log?edit=${log.id}`} aria-label={`Edit ${f.title} viewing on ${log.date}`}>Edit</Link>
            </div>
            {log.note && <p className="prose">{log.note}</p>}
          </div>
        ))}
      </details>
    </li>
  );
}
