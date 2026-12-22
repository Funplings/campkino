import { Button } from '@tangible/ui';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Columns, MemberLink, NotFound, Panel, ThreadTable, useTitle } from '../components';
import { sawWhen, useStore, useFilmViewings } from '../store';

/** Where you land after logging a film: the conversation to join, or the one to start. */
export function Talk() {
  const { id = '' } = useParams();
  const { state } = useLocation();
  const { data, film, me, myLog, threadsFor } = useStore();
  const f = film(id);
  const { viewers, logCount, isError } = useFilmViewings(id);
  useTitle(f ? `Talk about ${f.title}` : 'Not found');
  if (!f) return <NotFound what="This film" />;

  // A backdated rewatch can be the newest entry without being the latest viewing.
  const mine = state?.viewingId
    ? data.logs.find(log => log.id === state.viewingId && log.filmId === id)
    : myLog(id);
  const threads = threadsFor(id);
  const people = viewers.filter(v => v.memberId !== me.id);
  const start = mine?.note ? `#/new?log=${mine.id}` : `#/new?film=${id}`;

  return (
    <>
      <h1 className="h1">Who else is thinking about {f.title}?</h1>
      <Columns
        side={
          <Panel title="People who saw it">
            {isError ? <p>Couldn’t load viewings.</p> : logCount === undefined ? <p>Loading viewings…</p> :
              people.length === 0 && <p>{mine ? 'You are the first.' : 'No other viewers yet.'}</p>}
            <ul className="list">
              {people.map(({ memberId, date }) => (
                <li key={memberId}>
                  <MemberLink id={memberId} avatar />
                  <div className="meta">{date ? `Saw it ${sawWhen(date)}` : 'Rated without a log'}</div>
                </li>
              ))}
            </ul>
          </Panel>
        }
      >
        {threads.length > 0 && (
          <section className="stack-sm">
            <h2 className="h2">Join a discussion</h2>
            <ThreadTable threads={threads} label={`Discussions about ${f.title}`} />
            <div><Link to={`/film/${id}`}>See the whole board</Link></div>
          </section>
        )}
        <Panel
          title={mine?.note ? 'Start a discussion from your notes' : 'Start a discussion'}
          foot={<Button href={start} label="Start a discussion" theme="primary" variant={threads.length ? 'outline' : 'solid'} />}
        >
          <p className="prose">{mine?.note || `${threads.length ? 'Ask something new' : 'No one has started a discussion yet. Ask the first question'} about ${f.title}.`}</p>
        </Panel>
      </Columns>
    </>
  );
}
