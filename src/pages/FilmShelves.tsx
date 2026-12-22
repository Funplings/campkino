import { Button } from '@tangible/ui';
import { Link } from 'react-router-dom';
import { useDetails, useTitle } from '../components';
import { useStore } from '../store';
import { posterUrl } from '../tmdb';
import type { Film } from '../types';
import { useWatchlist } from '../useWatchlist';
import './FilmShelves.css';

export function Shelf({ films }: { films: Film[] }) {
  return (
    <ul className="film-shelf">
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

const PREVIEW_COUNT = 6;

function SavedFilms({ preview = false }: { preview?: boolean }) {
  const { data } = useStore();
  const { saved, busy, failed, retry } = useWatchlist();
  const ids = [...saved].reverse();
  const byId = new Map(data.films.map(f => [f.id, f]));
  const films = ids.flatMap(id => byId.get(id) ?? []);
  useDetails(ids.slice(0, PREVIEW_COUNT));

  if (failed) return <Button variant="outline" label="Retry loading watchlist" onClick={retry} />;
  if (busy) return <p className="light">Loading watchlist…</p>;
  if (!films.length) return <p className="light">Bookmark a film to add it to your watchlist.</p>;
  return (
    <>
      <Shelf films={preview ? films.slice(0, PREVIEW_COUNT) : films} />
      {preview && <Link className="watchlist-link" to="/watchlist">View all</Link>}
    </>
  );
}

export function Watchlist() {
  return (
    <section className="member-watchlist">
      <h2>Your watchlist</h2>
      <SavedFilms preview />
    </section>
  );
}

export function WatchlistPage() {
  const { me } = useStore();
  useTitle('Your watchlist');
  return (
    <div className="watchlist-page stack">
      <div className="title-row">
        <h1 className="h1 browse-title">Your watchlist</h1>
        <Link to={`/member/${me.id}`}>Back to profile</Link>
      </div>
      <SavedFilms />
    </div>
  );
}
