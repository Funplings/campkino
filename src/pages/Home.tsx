import { Pager, SegmentedControl, Select } from '@tangible/ui';
import { useThreadReads } from '../useActivity';
import { Link, useSearchParams } from 'react-router-dom';
import { LinkButton, SubjectLink, MemberLink, ThreadLink, useDetails, useTitle } from '../components';
import { newReplies } from '../discussionVisits';
import { searchThreads } from '../search';
import { ago, dateTime, useStore } from '../store';
import { usePhone } from '../usePhone';
import { Shelf } from './FilmShelves';
import { posterUrl } from '../tmdb';
import './Home.css';

export function Home() {
  const { data, me, nameOf, film, trending } = useStore();
  const { reads } = useThreadReads();
  const phone = usePhone();
  const [params, setParams] = useSearchParams();
  const query = params.get('q')?.trim() ?? '';
  useTitle(query ? `Discussions about “${query}”` : 'Discussions');
  const oldest = params.get('sort') === 'oldest';
  const seenOnly = params.get('films') === 'seen';
  const seen = new Set(data.logs.map(log => log.filmId));
  const category = params.get('category');
  const filter = category === 'casual' || category === 'serious' ? category : 'all';
  const eligible = data.threads.filter(t => (!seenOnly || (t.filmId && seen.has(t.filmId)))
    && (filter === 'all' || t.category === filter));
  const threads = searchThreads(eligible, query, id => film(id)?.title ?? '')
    .sort((a, b) => oldest ? a.latest.at - b.latest.at : b.latest.at - a.latest.at);

  const cleared = new URLSearchParams(params);
  cleared.delete('q');
  cleared.delete('page');
  const pageSize = Number(params.get('size'));
  const size = [10, 20, 50].includes(pageSize) ? pageSize : 10;
  const pages = Math.ceil(threads.length / size);
  const page = Math.max(1, Math.min(pages, Math.floor(Number(params.get('page'))) || 1));
  const visible = threads.slice((page - 1) * size, page * size);
  const films = query ? [] : trending(6);
  useDetails([...visible.flatMap(({ thread }) => thread.filmId ?? []), ...films.map(f => f.id)]);
  const changeView = (key: 'films' | 'sort' | 'category', value?: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete('page');
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const changePage = (next: number, count = size) => {
    const query = new URLSearchParams(params);
    query.set('page', String(next));
    query.set('size', String(count));
    setParams(query);
  };

  return (
    <div className="home-page">
      <div className="title-row home-heading">
        <h1 className="h1 browse-title">Discussions</h1>
        <div className="home-actions">
          <LinkButton to="/log" label="Log a film" variant="outline" leftIconName="plus" />
          <LinkButton to="/new" label="New discussion" leftIconName="edit-solid" />
        </div>
      </div>
      {query && <div className="title-row home-results">
        <span role="status">{threads.length} {threads.length === 1 ? 'discussion' : 'discussions'} for “{query}”</span>
        <Link to={{ pathname: '/', search: cleared.toString() }}>Clear search</Link>
      </div>}
      <div className="title-row home-filters">
        <SegmentedControl className="discussion-filter" aria-label="Which films" value={seenOnly ? 'seen' : 'all'}
          onValueChange={value => changeView('films', value === 'seen' ? 'seen' : undefined)}
          variant="outline" size="sm">
          <SegmentedControl.Item value="all">All subjects</SegmentedControl.Item>
          <SegmentedControl.Item value="seen">Films I’ve seen</SegmentedControl.Item>
        </SegmentedControl>
        <SegmentedControl aria-label="Discussion category" value={filter} variant="outline" size="sm"
          onValueChange={value => changeView('category', value === 'all' ? undefined : String(value))}>
          <SegmentedControl.Item value="all">All</SegmentedControl.Item>
          <SegmentedControl.Item value="casual">Casual</SegmentedControl.Item>
          <SegmentedControl.Item value="serious">Serious</SegmentedControl.Item>
        </SegmentedControl>
        <Select aria-label="Sort discussions" value={oldest ? 'oldest' : 'newest'}
          onValueChange={value => changeView('sort', value === 'oldest' ? 'oldest' : undefined)}>
          <Select.Trigger />
          <Select.Content>
            <Select.Option value="newest">Newest</Select.Option>
            <Select.Option value="oldest">Oldest</Select.Option>
          </Select.Content>
        </Select>
      </div>
      {threads.length > 10 && (
        <div className="discussion-pager">
          <Pager currentPage={page} totalPages={pages} onPageChange={next => changePage(next)}
            pageSize={size} pageSizeOptions={[10, 20, 50]} navStyle="icon" mode={phone ? 'simple' : 'smart'}
            onPageSizeChange={next => changePage(1, next)} />
        </div>
      )}
      {threads.length === 0 ? (
        <div className="empty" role="status">
          {query ? 'No matching discussions.' : seenOnly ? 'No discussions yet for films you’ve logged. Try All subjects.' : 'No discussions yet. Start the first one.'}
        </div>
      ) : (
        <ul className="home-threads" aria-label="Discussions">
          {visible.map(({ thread, latest, matchingReply }) => {
            const movie = thread.filmId ? film(thread.filmId) : undefined;
            const replies = thread.posts.length - 1;
            const fresh = newReplies(thread, me.id, reads?.get(thread.id));
            const timestamp = <time dateTime={new Date(latest.at).toISOString()} title={dateTime(latest.at)}>{ago(latest.at, phone && replies > 0)}</time>;
            return (
              <li key={thread.id}>
                <div className="home-poster" aria-hidden="true">
                  {thread.person?.profile && <img alt="" src={posterUrl(thread.person.profile)} loading="lazy" />}
                  {movie?.year}
                  {movie?.poster && (
                    <Link to={`/film/${movie.id}`} tabIndex={-1}>
                      <img key={movie.poster} src={posterUrl(movie.poster, 92)} srcSet={`${posterUrl(movie.poster)} 2x`}
                        alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />
                    </Link>
                  )}
                </div>
                <div className="home-summary">
                  <ThreadLink className="home-topic" thread={thread} />
                  <div className="meta home-byline">
                    <span><SubjectLink thread={thread} /></span>
                    <span>{thread.category === 'serious' ? 'Serious' : 'Casual'}</span>
                    <span>By <MemberLink id={thread.posts[0].authorId} /></span>
                    {matchingReply && (
                      <Link className="home-match" to={`/discussion/${thread.id}?reply=${encodeURIComponent(matchingReply.id)}`}>
                        Jump to matching reply
                      </Link>
                    )}
                  </div>
                </div>
                <div className="meta home-count">
                  {replies ? `${replies} ${replies === 1 ? 'reply' : 'replies'}` : <strong>Reply first</strong>}
                  {fresh.length > 0 && (
                    <Link to={`/discussion/${thread.id}?reply=${encodeURIComponent(fresh[0].id)}`}
                      title="Jump to the first reply since you last opened this discussion">
                      {fresh.length} new<span className="tui-visually-hidden"> {fresh.length === 1 ? 'reply' : 'replies'} since your last visit</span>
                    </Link>
                  )}
                </div>
                <div className="meta home-latest">
                  {replies > 0 ? (
                    <Link to={`/discussion/${thread.id}?reply=${encodeURIComponent(latest.id)}`}
                      title="Jump to latest reply">
                      <span className="tui-visually-hidden">Jump to latest reply. </span>
                      <span>{nameOf(latest.authorId)} replied</span> {timestamp}
                    </Link>
                  ) : timestamp}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!query && <section className="home-trending">
        <h2 className="h2">Trending films</h2>
        {films.length ? <Shelf films={films} /> : <p>Films will appear here as people discuss them.</p>}
        <Link to="/films">View and search films</Link>
      </section>}
    </div>
  );
}
