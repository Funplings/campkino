import { Button } from '@tangible/ui';
import { Link } from 'react-router-dom';
import { ThreadTable, useDetails, useTitle } from '../components';
import { useStore } from '../store';
import { posterUrl } from '../tmdb';
import type { Film } from '../types';
import { useWatchlist } from '../useWatchlist';
import './Home.css';

function Shelf({ films }: { films: Film[] }) {
  useDetails(films.slice(0, 6).map(f => f.id));
  return (
    <ul className="home-shelf">
      {films.map(f => (
        <li key={f.id}>
          <Link to={`/film/${f.id}`}>
            <span>{f.poster ? <img src={posterUrl(f.poster, 342)} loading="lazy" alt="" /> : f.year}</span>
            {f.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Home() {
  useTitle('Home');
  const { data, film, popular, trending } = useStore();
  const { saved, busy, failed, retry } = useWatchlist();
  const watchlist = [...saved].reverse().flatMap(id => film(id) ?? []);
  const skip = new Set([...saved, ...data.logs.map(log => log.filmId)]);
  const suggested = [...trending(data.films.length), ...data.films].filter(f => {
    if (skip.has(f.id)) return false;
    skip.add(f.id);
    return true;
  }).slice(0, 6);

  return (
    <div className="home-page stack">
      <div className="title-row">
        <h1 className="h1">Home</h1>
        <Button href="#/log" label="Log a film" leftIconName="plus" />
      </div>
      <section>
        <div className="title-row">
          <h2>Your watchlist</h2>
          <Link to="/films">Browse films</Link>
        </div>
        {failed ? <Button variant="outline" label="Retry loading watchlist" onClick={retry} /> :
          busy ? <p className="light">Loading watchlist…</p> :
          watchlist.length ? <Shelf films={watchlist} /> :
          <p className="light">Bookmark a film to add it to your watchlist.</p>}
      </section>
      {suggested.length > 0 && <section>
        <h2>Suggested films</h2>
        <Shelf films={suggested} />
      </section>}
      <section>
        <div className="title-row">
          <h2>Popular discussions</h2>
          <Link to="/discussions">View all</Link>
        </div>
        <ThreadTable threads={popular(data.threads).slice(0, 3)} label="Popular discussions"
          empty={<Button href="#/new" label="Start a discussion" />} />
      </section>
    </div>
  );
}
