import { Button, SegmentedControl } from '@tangible/ui';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Columns, Panel, ThreadTable, useTitle } from '../components';
import { posterUrl } from '../tmdb';
import { useStore } from '../store';

export function Discussions() {
  useTitle('Popular discussions');
  const { data, popular, myLog, trending } = useStore();
  // Someone who logged no films would otherwise land on an empty page.
  const [view, setView] = useState<'seen' | 'all'>(() => (data.logs.length ? 'seen' : 'all'));

  const seen = data.threads.filter((t) => t.filmIds.some((id) => myLog(id)));
  const threads = popular(view === 'seen' ? seen : data.threads);

  return (
    <Columns
      side={
        <Panel title="Trending films">
          <ol className="trending">
            {trending(6).map((f) => (
              <li key={f.id}>
                <Link to={`/film/${f.id}`} className="trending__poster" tabIndex={-1} aria-hidden>
                  {f.poster && <img src={posterUrl(f.poster, 92)} alt="" width={40} height={60} />}
                </Link>
                <div>
                  <Link to={`/film/${f.id}`}>{f.title}</Link>
                  <div className="meta">{f.year}{f.director && `, ${f.director}`}</div>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      }
    >
      <div className="title-row">
        <h1 className="h1 browse-title">Popular discussions</h1>
        <SegmentedControl className="discussion-filter" aria-label="Which films" value={view} onValueChange={(v) => setView(v as 'seen' | 'all')} variant="outline" size="sm">
          <SegmentedControl.Item value="seen">Films I've seen</SegmentedControl.Item>
          <SegmentedControl.Item value="all">All films</SegmentedControl.Item>
        </SegmentedControl>
      </div>
      <ThreadTable
        key={view} threads={threads} label="Popular discussions" paginate
        empty={<><p>No one has discussed a film that you watched yet.</p><Button href="#/new" label="Start a discussion" variant="outline" /></>}
      />
    </Columns>
  );
}
