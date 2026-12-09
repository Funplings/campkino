import { Button } from '@tangible/ui';
import { Link, useParams } from 'react-router-dom';
import { Columns, MemberLink, NotFound, Panel, ThreadTable, useTitle } from '../components';
import { sawWhen, useStore, useViewings } from '../store';

/** Where you land after logging a film: the conversation to join, or the one to start. */
export function Talk() {
  const { id = '' } = useParams();
  const { film, me, data, myLog, threadsFor, activeFlags } = useStore();
  const f = film(id);
  const viewings = useViewings({ film_id: id });
  useTitle(f ? `Talk about ${f.title}` : 'Not found');
  if (!f) return <NotFound what="This film" />;

  const mine = myLog(id);
  const lastLog = (memberId: string) => viewings.find((v) => v.memberId === memberId);
  const threads = threadsFor(id);
  const wants = new Set(activeFlags().filter((x) => x.filmId === id).map((x) => x.memberId));
  const people = data.members
    .filter((m) => m.id !== me.id && (wants.has(m.id) || lastLog(m.id)))
    .sort((a, b) => Number(wants.has(b.id)) - Number(wants.has(a.id)) || (lastLog(b.id)?.date ?? '').localeCompare(lastLog(a.id)?.date ?? ''));
  const start = mine?.note ? `#/new?log=${mine.id}` : `#/new?film=${id}`;

  return (
    <>
      <h1 className="h1">Who else is thinking about {f.title}?</h1>
      <Columns
        side={
          <Panel title="People who saw it">
            {people.length === 0 && <p>You are the first.</p>}
            <ul className="list">
              {people.map((m) => {
                const log = lastLog(m.id);
                return (
                  <li key={m.id}>
                    <MemberLink id={m.id} avatar />
                    <div className="meta">
                      {[wants.has(m.id) && 'Wants to talk now', log && `Saw it ${sawWhen(log.date)}`].filter(Boolean).join(' · ')}
                    </div>
                  </li>
                );
              })}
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
