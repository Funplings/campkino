import { Button } from '@tangible/ui';
import { Link, useSearchParams } from 'react-router-dom';
import { fold, ThreadTable, useTitle } from '../components';
import { sameFilm, useStore } from '../store';
import { useTmdbSearch } from '../tmdb';

export function Search() {
  const [params] = useSearchParams();
  const { data, popular, film } = useStore();
  const q = params.get('q') ?? '';
  const has = (s?: string) => !!s && fold(s).includes(fold(q));
  useTitle(`Search: ${q}`);

  const { films: found, pending, failed, more: hasMore, fetching, next, retry } = useTmdbSearch(q);
  const films = data.films.filter((f) => has(f.title) || has(f.director));
  const more = [];
  for (const t of found) {
    const known = sameFilm(data.films, t);
    if (!known) more.push(t);
    else if (!films.includes(known)) films.push(known);
  }
  const threads = popular(data.threads.filter((t) => has(t.title) || t.posts.some((p) => has(p.body)) || t.filmIds.some((id) => has(film(id)?.title))));

  return (
    <>
      <h1 className="h1">Results for “{q}”</h1>
      <section className="stack-sm">
        <h2 className="h2">Films</h2>
        {films.length + more.length > 0 && (
          <ul className="list">
            {films.map((f) => <li key={f.id}><Link to={`/film/${f.id}`}>{f.title} ({f.year})</Link>{f.director && <div className="meta">{f.director}</div>}</li>)}
            {more.map((t) => <li key={t.tmdbId}><Link to={`/tmdb/${t.tmdbId}`}>{t.title} ({t.year})</Link></li>)}
          </ul>
        )}
        {pending ? <div className="empty" role="status">Searching…</div>
          : failed ? <div className="empty">The full film list is not available now. <Button variant="link" label="Try again" onClick={() => void retry()} /></div>
          : films.length + more.length === 0 && <div className="empty">No films found.</div>}
        {hasMore && !failed && <div><Button variant="outline" label="Show more films" loading={fetching} onClick={() => void next()} /></div>}
      </section>
      <section className="stack-sm">
        <h2 className="h2">Discussions</h2>
        <ThreadTable threads={threads} label="Discussions found" empty="No discussions found." />
      </section>
    </>
  );
}
