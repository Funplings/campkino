import { Avatar, Rating } from '@tangible/ui';
import { Link, useParams } from 'react-router-dom';
import { LinkButton, NotFound, ThreadTable, useDetails, useTitle } from '../components';
import { toDate, useStore, useViewings } from '../store';
import { posterUrl } from '../tmdb';
import { Watchlist } from './FilmShelves';
import './Member.css';

function ProfileFilm({ id }: { id: string }) {
  const { film, filmName } = useStore();
  const movie = film(id);
  return (
    <Link className="profile-film" to={`/film/${id}`} title={filmName(id)}>
      {movie?.poster ? <img src={posterUrl(movie.poster, 342)} alt={filmName(id)} /> : filmName(id)}
    </Link>
  );
}

export function MemberPage() {
  const { id = '' } = useParams();
  const { data, me, member, lastPost } = useStore();
  const recent = useViewings({ member_id: id }).slice(0, 4);
  const m = member(id);
  const favorites = Array.from({ length: 4 }, (_, i) => m?.favorites?.[i] ?? null);
  useDetails([...favorites.filter(id => id !== null), ...recent.map(v => v.filmId)]);
  useTitle(m ? m.name : 'Not found');
  if (!m) return <NotFound what="This member" />;

  const self = m.id === me.id;
  const started = data.threads.filter(t => t.posts[0].authorId === id).sort((a, b) => lastPost(b) - lastPost(a));

  return (
    <div className="profile-page">
      <header className="member-head">
        <Avatar name={m.name} size="lg" decorative />
        <h1 className="h1">{m.name}</h1>
        {self && <LinkButton to="/profile" label="Edit profile" variant="outline" />}
      </header>
      {m.bio && <p className="prose">{m.bio}</p>}
      <div className={self ? 'profile-layout with-watchlist' : 'profile-layout'}>
        {(self || favorites.some(Boolean)) && (
          <section className="profile-favorites">
            <h2>Favorite films</h2>
            <div className="profile-posters">
              {favorites.map((filmId, i) => filmId ? <ProfileFilm key={filmId} id={filmId} /> :
                <div className="profile-film" key={i} aria-hidden="true" />)}
            </div>
          </section>
        )}
        <section className="profile-activity">
          <h2>Recent activity</h2>
          {recent.length ? (
            <div className="profile-posters">
              {recent.map(v => (
                <div key={v.id}>
                  <ProfileFilm id={v.filmId} />
                  <div className="profile-caption">
                    {v.date ? <time dateTime={v.date}>{toDate(v.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time> : <span>Date unknown</span>}
                    {v.score != null && <Rating readOnly max={10} value={v.score} size="sm" gap="0" theme="primary" />}
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="light">No films logged yet.</p>}
        </section>
        {self && <aside><Watchlist /></aside>}
        <section className="profile-threads">
          <h2>Discussions started</h2>
          <ThreadTable key={id} threads={started} label="Discussions started" paginate />
        </section>
      </div>
    </div>
  );
}
