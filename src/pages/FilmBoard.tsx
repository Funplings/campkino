import { useQuery } from '@tanstack/react-query';
import { useWatchlist } from '../useWatchlist';
import { Button, IconButton } from '@tangible/ui';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { MemberLink, NotFound, Poster, ThreadTable, useDetails, useTitle } from '../components';
import { ago, sawWhen, useStore, useFilmViewings } from '../store';
import { FilmScore } from '../FilmScore';
import { useState } from 'react';
import { backdropUrl, filmService, profileUrl } from '../tmdb';
import './FilmBoard.css';

type Credit = { name: string; role: string; profile?: string | null };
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

const personLink = (name: string) => `/films?person=${encodeURIComponent(name)}`;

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
        {credits.map(({ name, role, profile }, i) => (
          <div key={`${name}-${i}`}>
            <Link to={personLink(name)}>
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
  const [params] = useSearchParams();
  const { myLog, film, threadsFor } = useStore();
  const { saved, toggle, busy: saving, failed, retry } = useWatchlist();
  const f = film(id);
  useTitle(f ? f.title : 'Not found');
  useDetails([id]);
  const { logCount, viewers, isError } = useFilmViewings(id);
  const { data: details } = useQuery({
    queryKey: ['overview', f?.tmdbId],
    queryFn: ({ signal }) => filmService<Overview>({ overview: f!.tmdbId! }, signal),
    enabled: !!f?.tmdbId, staleTime: 600_000, retry: false,
  });
  if (!f) return <NotFound what="This film" />;

  const threads = threadsFor(id);
  const mine = myLog(id);
  const directors = f.director?.split(', ') ?? [];
  const minutes = f.runtime ?? 0;
  const duration = [minutes >= 60 && `${Math.floor(minutes / 60)} hr`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
  const tabs = ['Overview', 'Discussions'];
  const requested = params.get('tab');
  // Keep links to the former tabs working.
  const tab = requested === 'Posts' || requested === 'Discussion'
    ? 'Discussions'
    : tabs.find(label => label === requested) ?? 'Overview';
  const start = <Button href={`#/new?film=${id}`} label="Start a discussion" size="sm" variant="outline" leftIconName="edit-solid" />;

  return (
    <article className="film-board stack">
      <header className="film-summary">
        {details?.backdrop && <FilmBackdrop key={details.backdrop} path={details.backdrop} />}
        <Poster film={f} />
        <div className="film-info">
          <h1>{f.title}</h1>
          <p className="light">{[f.year, duration, f.genres?.join(', ')].filter(Boolean).join(' · ')}</p>
          {!!directors.length && <p className="light">Directed by {directors.map((name, i) =>
            <span key={name}>{i > 0 && ', '}<Link to={personLink(name)}>{name}</Link></span>)}</p>}
        </div>
        <div className="film-actions">
          <IconButton disabled={saving} icon={failed ? 'undo' : saved.has(id) ? 'bookmark-solid' : 'bookmark'} variant="outline" size="sm"
            label={failed ? 'Retry loading watchlist' : saved.has(id) ? 'Remove from watchlist' : 'Add to watchlist'} showTooltip onClick={failed ? retry : () => toggle(id)} />
          <Button href={mine ? `#/log?edit=${mine.id}` : `#/log?film=${id}`} theme="primary" variant="solid" size="sm"
            label={mine ? 'Edit log' : 'Log & rate'} />
          {mine && <Button href={`#/log?film=${id}`} variant="outline" size="sm" label="Log again" />}
        </div>
        {details?.synopsis && <p className="film-synopsis">{details.synopsis}</p>}
      </header>
      <nav aria-label="Film sections" className="film-tabs">
        {tabs.map((label) => <Link key={label} aria-current={label === tab ? 'page' : undefined}
          to={label === 'Overview' ? `/film/${id}` : `?tab=${encodeURIComponent(label)}`}>{label}</Link>)}
      </nav>
      {tab === 'Overview' && (
        <div className="film-columns">
          <div className="stack">
            <section className="stack-sm">
              <div className="title-row"><h2>Discussions</h2>{start}</div>
              {!threads.length && <p className="light">No discussions yet. Start the first one.</p>}
              <div className="film-previews">
                {threads.slice(0, 2).map((t) => (
                  <article className="film-preview" key={t.id}>
                    <div className="title-row"><MemberLink id={t.posts[0].authorId} /><span className="light">{ago(t.posts[0].at)}</span></div>
                    <Link to={`/discussion/${t.id}`}>{t.title}</Link>
                    <p className="light">{t.posts[0].body}</p>
                  </article>
                ))}
              </div>
              {!!threads.length && <div><Link to="?tab=Discussions">{threads.length === 1 ? 'View discussion' : `All ${threads.length} discussions`}</Link></div>}
            </section>
            <Credits title="Cast" credits={details?.cast ?? (f.cast ?? []).slice(0, 6).map(name => ({ name, role: '' }))} />
            <Credits title="Crew" credits={details?.crew ?? directors.map(name => ({ name, role: 'Director' }))} />
          </div>
          <aside className="stack">
            <FilmScore id={id} />
            <section className="stack-sm">
              <h2>Viewings</h2>
              {isError ? <p>Couldn’t load viewings.</p> : logCount === undefined ? <p>Loading viewings…</p> : <>
                <div className="title-row">
                  <span>{logCount} {logCount === 1 ? 'log' : 'logs'}</span>
                  <Link to={`/film/${id}/talk`}>{viewers.length} {viewers.length === 1 ? 'member' : 'members'}</Link>
                </div>
                {viewers.slice(0, 5).map(({ memberId, date }) => (
                  <div className="title-row" key={memberId}>
                    <MemberLink id={memberId} avatar />
                    <span className="light">{date ? sawWhen(date) : 'Rated without a log'}</span>
                  </div>
                ))}
              </>}
            </section>
          </aside>
        </div>
      )}
      {tab === 'Discussions' && <section className="stack-sm">
        <div className="title-row"><h2>Discussions</h2>{start}</div>
        <ThreadTable threads={threads} label={`Discussions about ${f.title}`} films={false} />
      </section>}
    </article>
  );
}
