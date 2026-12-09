import { Button, Chip } from '@tangible/ui';
import { Link, useParams } from 'react-router-dom';
import { Columns, MemberLink, NotFound, Panel, Poster, tagLink, ThreadTable, useAct, useDetails, useTitle } from '../components';
import { sawWhen, useStore } from '../store';

export function FilmBoard() {
  const { id = '' } = useParams();
  const { data, film, me, threadsFor, activeFlags, toggleFlag } = useStore();
  const f = film(id);
  useTitle(f ? f.title : 'Not found');
  useDetails([id]);
  const { busy, act } = useAct();
  if (!f) return <NotFound what="This film" />;

  const threads = threadsFor(id);
  const flags = activeFlags().filter((x) => x.filmId === id);
  const flagged = flags.some((x) => x.memberId === me.id);
  const mine = data.logs.filter((l) => l.filmId === id);

  return (
    <>
      <div className="film-head">
        <Poster film={f} />
        <div className="stack-sm">
          <h1 className="h1">{f.title} <span className="light">({f.year})</span></h1>
          {f.director && <p>Directed by {f.director}</p>}
          <div className="row">
            <Button href={`#/new?film=${id}`} label="Start a discussion" theme="primary" />
            <Button variant="outline" aria-pressed={flagged} leftIconName={flagged ? 'system/check' : undefined} label="I want to talk about this" disabled={busy} onClick={() => void act(() => toggleFlag(id))} />
            {mine.length === 0 && <Button href={`#/log?film=${id}`} variant="ghost" label="Log this film" />}
          </div>
        </div>
      </div>
      <Columns
        side={
          <>
            <Panel title="Wants to talk now">
              {flags.length === 0 && <p>No one right now.</p>}
              <ul className="list">
                {flags.map((x) => <li key={x.memberId}><MemberLink id={x.memberId} avatar /></li>)}
              </ul>
            </Panel>
            {mine.length > 0 && (
              <Panel title="Your notes">
                <ul className="list">
                  {mine.map((l) => (
                    <li key={l.id} className="stack-xs">
                      <p>You saw it {sawWhen(l.date)}.</p>
                      {l.note && <p className="prose">{l.note}</p>}
                      {l.tags.length > 0 && <div className="row">{l.tags.map((t) => <Chip key={t} as="a" href={tagLink(t)} size="sm">{t}</Chip>)}</div>}
                      <div><Link to={`/log?edit=${l.id}`}>{l.note || l.tags.length ? 'Edit' : 'Add notes'}</Link></div>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </>
        }
      >
        <section className="stack-sm">
          <h2 className="h2">Discussions</h2>
          <ThreadTable threads={threads} label={`Discussions about ${f.title}`} films={false} empty="No discussions yet. Start the first one." />
        </section>
      </Columns>
    </>
  );
}
