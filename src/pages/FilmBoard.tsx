import { useQuery } from '@tanstack/react-query';
import { Button, Chip } from '@tangible/ui';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { MemberLink, NotFound, Poster, tagLink, ThreadTable, useDetails, useTitle } from '../components';
import { ago, sawWhen, useStore, useViewings } from '../store';
import { FilmScore } from '../FilmScore';
import { filmService } from '../tmdb';
import './FilmBoard.css';

type Credit = { name: string; role: string };
type Overview = { synopsis: string; cast: Credit[]; crew: Credit[] };

function Person({ name }: { name: string }) {
  return <Link to={`/films?person=${encodeURIComponent(name)}`}>{name}</Link>;
}

function Credits({ title, credits, people }: { title: string; credits: Credit[]; people: string[] }) {
  if (!credits.length) return null;
  return (
    <section className="stack-sm">
      <h2>{title}</h2>
      <div className="film-credits">
        {credits.map(({ name, role }, i) => (
          <div key={i}>
            {people.includes(name) ? <Person name={name} /> : name}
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
  const { data, film, threadsFor } = useStore();
  const f = film(id);
  useTitle(f ? f.title : 'Not found');
  useDetails([id]);
  const viewings = useViewings({ film_id: id });
  const { data: details } = useQuery({
    queryKey: ['overview', f?.tmdbId],
    queryFn: ({ signal }) => filmService<Overview>({ overview: f!.tmdbId! }, signal),
    enabled: !!f?.tmdbId, staleTime: 600_000, retry: false,
  });
  if (!f) return <NotFound what="This film" />;

  const threads = threadsFor(id);
  const mine = data.logs.filter((l) => l.filmId === id);
  const viewers = new Set(viewings.map((v) => v.memberId));
  const directors = f.director?.split(', ') ?? [];
  const people = [...directors, ...(f.cast ?? [])];
  const minutes = f.runtime ?? 0;
  const duration = [minutes >= 60 && `${Math.floor(minutes / 60)} hr`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
  const tabs = ['Overview', 'Posts', 'Discussion', 'Your notes'];
  const tab = tabs.find((label) => label === params.get('tab')) ?? 'Overview';
  const start = <Button href={`#/new?film=${id}`} label="Start a discussion" size="sm" variant="outline" leftIconName="system/edit" />;

  const notes = (
    <section className="stack-sm">
      <h2>Your notes</h2>
      {!mine.length && <Link to={`/log?film=${id}`}>Log this film</Link>}
      {mine.map((l) => (
        <div key={l.id} className="stack-xs">
          <p>You saw it {sawWhen(l.date)}.</p>
          {l.note && <p className="prose">{l.note}</p>}
          {!!l.tags.length && <div className="row">{l.tags.map((t) => <Chip key={t} as="a" href={tagLink(t)} size="sm">{t}</Chip>)}</div>}
          <Link to={`/log?edit=${l.id}`}>{l.note || l.tags.length ? 'Edit' : 'Add notes'}</Link>
        </div>
      ))}
    </section>
  );

  return (
    <article className="film-board stack">
      <header className="film-summary">
        <Poster film={f} />
        <div className="film-info">
          <h1>{f.title}</h1>
          <p className="light">{[f.year, duration, f.genres?.join(', ')].filter(Boolean).join(' · ')}</p>
          {!!directors.length && <p className="light">Directed by {directors.map((name, i) =>
            <span key={name}>{i > 0 && ', '}<Person name={name} /></span>)}</p>}
        </div>
        <div className="film-actions">
          <Button href={`#/log?film=${id}`} variant="outline" size="sm" label={mine.length ? 'Log again' : 'Log this film'} />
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
              {!!threads.length && <div><Link to="?tab=Discussion">{threads.length === 1 ? 'View discussion' : `All ${threads.length} discussions`}</Link></div>}
            </section>
            <Credits title="Cast" people={people} credits={details?.cast ?? (f.cast ?? []).slice(0, 6).map(name => ({ name, role: '' }))} />
            <Credits title="Crew" people={people} credits={details?.crew ?? directors.map(name => ({ name, role: 'Director' }))} />
          </div>
          <aside className="stack">
            <FilmScore id={id} />
            <section className="stack-sm">
              <h2>Viewings</h2>
              <div className="title-row"><strong>{viewings.length}</strong><Link to={`/film/${id}/talk`}>{viewers.size} {viewers.size === 1 ? 'member' : 'members'}</Link></div>
              {viewings.slice(0, 5).map(v => <div className="title-row" key={v.id}><MemberLink id={v.memberId} avatar /><span className="light">{sawWhen(v.date)}</span></div>)}
            </section>
            {notes}
          </aside>
        </div>
      )}
      {tab === 'Your notes' && notes}
      {tab === 'Discussion' && <section className="stack-sm">
        <div className="title-row"><h2>Discussions</h2>{start}</div>
        <ThreadTable threads={threads} label={`Discussions about ${f.title}`} films={false} />
      </section>}
      {tab === 'Posts' && <section className="stack-sm">
        <div className="title-row"><h2>Posts</h2>{start}</div>
        {!threads.length && <p>No posts yet.</p>}
        {threads.flatMap(t => t.posts.map(post => ({ t, post }))).sort((a, b) => b.post.at - a.post.at).map(({ t, post }) => (
          <article key={post.id} className="film-preview">
            <div className="title-row"><MemberLink id={post.authorId} /><span className="light">{ago(post.at)}</span></div>
            <Link to={`/discussion/${t.id}`}>{t.title}</Link>
            <p className="prose">{post.body}</p>
          </article>
        ))}
      </section>}
    </article>
  );
}
