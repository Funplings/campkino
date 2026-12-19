import { Button } from '@tangible/ui';
import { Link } from 'react-router-dom';
import { FilmLinks, MemberLink, ReplyCount, ThreadDate, ThreadTable, useDetails, useTitle } from '../components';
import { ago, useStore } from '../store';
import { posterUrl } from '../tmdb';
import { usePhone } from '../usePhone';
import type { Film, Thread } from '../types';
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

function MobileDiscussions({ threads }: { threads: Thread[] }) {
  const { film, lastPost } = useStore();
  useDetails(threads.flatMap(t => t.filmIds));
  if (!threads.length) return <p>No discussions yet.</p>;
  return (
    <ul className="home-discussions" aria-label="Popular discussions">
      {threads.map(t => {
        const poster = film(t.filmIds[0])?.poster;
        const opener = t.posts[0];
        const path = `/discussion/${t.id}`;
        return (
          <li key={t.id}>
            <Link className="home-discussions__poster" to={`/film/${t.filmIds[0]}`} tabIndex={-1} aria-hidden>
              {poster && <img src={posterUrl(poster, 92)} srcSet={`${posterUrl(poster)} 2x`} alt="" loading="lazy" />}
            </Link>
            <div className="home-discussions__details">
              <div className="meta"><FilmLinks ids={t.filmIds} /></div>
              <Link className="thread-title" to={path}>{t.title}</Link>
              <div className="thread-author meta">
                <MemberLink id={opener.authorId} avatar />
                <ThreadDate at={opener.at} />
              </div>
              <Link className="home-discussions__replies meta" to={path}>
                <ReplyCount count={t.posts.length - 1} />
                <span>{t.posts.length > 1 ? `Last reply ${ago(lastPost(t)).replace(/^(Just|Yesterday|Last)/, word => word.toLowerCase())}` : 'No replies yet'}</span>
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Home() {
  useTitle('Home');
  const { data, film, popular, trending } = useStore();
  const phone = usePhone();
  const discussions = popular(data.threads).slice(0, 3);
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
        <h1 className="h1 browse-title">Home</h1>
        <div className="row">
          <Button href="#/log" label="Log a film" leftIconName="plus" />
          <Button href="#/new" label="Start a discussion" leftIconName="edit-solid" variant="outline" />
        </div>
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
        {phone ? <MobileDiscussions threads={discussions} /> : <ThreadTable threads={discussions} label="Popular discussions" />}
      </section>
    </div>
  );
}
