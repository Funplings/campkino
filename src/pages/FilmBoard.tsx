import { useQuery } from '@tanstack/react-query';
import { useWatchlist } from '../useWatchlist';
import { Icon, IconButton, Rating } from '@tangible/ui';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { LinkButton, NotFound, tagLink, Poster, DiscussionSections, useDetails, useTitle } from '../components';
import { toDate, useStore } from '../store';
import { FilmScore } from '../FilmScore';
import { useState } from 'react';
import { backdropUrl, filmService, profileUrl } from '../tmdb';
import './FilmBoard.css';

type Credit = { id?: string; name: string; role: string; profile?: string | null };
type Overview = { backdrop?: string | null; synopsis: string; cast: Credit[]; crew: Credit[] };

function FilmBackdrop({ path }: { path: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img className="film-backdrop" alt="" fetchPriority="high"
      src={backdropUrl(path, 1280)}
      srcSet={`${backdropUrl(path, 780)} 780w, ${backdropUrl(path, 1280)} 1280w`}
      sizes="100vw" onError={() => setFailed(true)} />
  );
}

const personLink = (name: string, id?: string) => id ? `/person/${id}` : `/films?person=${encodeURIComponent(name)}`;

function Portrait({ name, profile }: Pick<Credit, 'name' | 'profile'>) {
  const [failed, setFailed] = useState(false);
  if (profile && !failed) {
    return <img className="film-portrait" src={profileUrl(profile)} alt="" width={80} height={80}
      loading="lazy" decoding="async" onError={() => setFailed(true)} />;
  }
  const words = name.trim().split(/\s+/);
  const initials = [words[0], ...(words.length > 1 ? [words.at(-1)!] : [])].map(w => Array.from(w)[0]).join('');
  return <span className="film-portrait" aria-hidden="true">{initials.toUpperCase()}</span>;
}

function Credits({ title, credits }: { title: string; credits: Credit[] }) {
  if (!credits.length) return null;
  return (
    <section className="stack-sm">
      <h2>{title}</h2>
      <div className="film-credits">
        {credits.map(({ id, name, role, profile }, i) => (
          <div key={`${name}-${i}`}>
            <Link to={personLink(name, id)}>
              <Portrait key={profile} name={name} profile={profile} />
              <span>{name}</span>
            </Link>
            {role && <p className="light">{role}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

export function FilmBoard() {
  const { id = '' } = useParams();
  const { data, film, threadsFor } = useStore();
  const [params] = useSearchParams();
  const { saved, toggle, busy: saving, failed, retry } = useWatchlist();
  const f = film(id);
  useTitle(f ? f.title : 'Not found');
  useDetails([id]);
  const { data: details } = useQuery({
    queryKey: ['overview', f?.tmdbId],
    queryFn: ({ signal }) => filmService<Overview>({ overview: f!.tmdbId! }, signal),
    enabled: !!f?.tmdbId, staleTime: 600_000, retry: false,
  });
  if (!f) return <NotFound what="This film" />;

  const threads = threadsFor(id);
  const logs = data.logs.filter(log => log.filmId === id);
  const mine = logs[0];
  const cast = f.credits?.filter(c => c.kind === 'cast').slice(0, 6) ?? [];
  const roles = new Map<string, Credit>();
  for (const c of f.credits ?? []) {
    if (c.kind !== 'crew') continue;
    const previous = roles.get(c.id);
    roles.set(c.id, { ...c, role: previous ? `${previous.role}, ${c.role}` : c.role });
  }
  const crew = [...roles.values()];
  const directors: Credit[] = f.credits?.filter(c => c.kind === 'crew' && c.role === 'Director') ?? [];
  if (!directors.length && f.director) directors.push({ name: f.director, role: 'Director' });
  const minutes = f.runtime ?? 0;
  const duration = [minutes >= 60 && `${Math.floor(minutes / 60)} hr`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');

  return (
    <article className="film-board stack">
      <header className="film-summary">
        {details?.backdrop && <FilmBackdrop key={details.backdrop} path={details.backdrop} />}
        <Poster film={f} />
        <div className="film-info">
          <h1>{f.title}</h1>
          <p className="film-metadata light">
            {!!f.year && <span><Icon name="calendar" label="Year" />{f.year}</span>}
            {duration && <span><Icon name="clock" label="Runtime" />{duration}</span>}
            {!!f.genres?.length && <span>
              <svg role="img" aria-label="Genre" width="1em" height="1em" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                <path d="M2 2h8l8 8-8 8-8-8Z" />
                <circle cx="6.5" cy="6.5" r="1.25" />
              </svg>
              {f.genres.join(', ')}
            </span>}
          </p>
          {!!directors.length && <p className="light">Directed by {directors.map(({ name, id }, i) =>
            <span key={id ?? name}>{i > 0 && ', '}<Link to={personLink(name, id)}>{name}</Link></span>)}</p>}
        </div>
        <div className="film-actions">
          <IconButton disabled={saving} focusableWhenDisabled icon={failed ? 'undo' : saved.has(id) ? 'bookmark-solid' : 'bookmark'} variant="outline" size="sm"
            label={failed ? 'Retry loading watchlist' : saved.has(id) ? 'Remove from watchlist' : 'Add to watchlist'} showTooltip onClick={failed ? retry : () => toggle(id)} />
          <LinkButton to={mine ? `/log?edit=${mine.id}` : `/log?film=${id}`} theme="primary" variant="solid" size="sm"
            label={mine ? 'Edit log' : 'Log this film'} />
          {mine && <LinkButton to={`/log?film=${id}`} variant="outline" size="sm" label="Log again" />}
        </div>
        {details?.synopsis && <p className="film-synopsis">{details.synopsis}</p>}
      </header>
      <div className="film-columns">
        <div className="stack">
          <DiscussionSections name={f.title} threads={threads} start={`/new?film=${id}`} />
          {mine && (
            <details key={id} className="viewing-history" open={params.get('logs') === '1'}>
              <summary>Your logs ({logs.length})</summary>
              {logs.map(log => (
                <div key={log.id} className="stack-xs">
                  <div className="title-row">
                    {log.date ? <time dateTime={log.date}>{toDate(log.date).toLocaleDateString(undefined, { dateStyle: 'medium' })}</time> : <span>Date unknown</span>}
                    {log.score ? <Rating readOnly max={10} value={log.score} size="sm" gap="0" theme="primary" /> : <span className="light">Unrated</span>}
                    <Link to={`/log?edit=${log.id}`} aria-label={log.date ? `Edit viewing on ${log.date}` : 'Edit undated viewing'}>Edit</Link>
                  </div>
                  {log.note && <p className="prose">{log.note}</p>}
                  {!!log.tags.length && <div className="row">{log.tags.map(tag => <Link key={tag} to={tagLink(tag)}>{tag}</Link>)}</div>}
                </div>
              ))}
            </details>
          )}
        </div>
        <aside className="stack">
          <FilmScore id={id} />
          <Credits title="Cast" credits={cast.length ? cast : details?.cast ?? (f.cast ?? []).slice(0, 6).map(name => ({ name, role: '' }))} />
          <Credits title="Crew" credits={crew.length ? crew : details?.crew ?? directors} />
        </aside>
      </div>
    </article>
  );
}
