import { Avatar } from '@tangible/ui';
import { Link, useParams } from 'react-router-dom';
import { Columns, NotFound, Panel, ThreadTable, useTitle } from '../components';
import { useStore, useViewings } from '../store';

export function MemberPage() {
  const { id = '' } = useParams();
  const { data, me, member, nameOf, popular, lastPost, myLog } = useStore();
  const viewings = useViewings({ member_id: id });
  const m = member(id);
  useTitle(m ? m.name : 'Not found');
  if (!m) return <NotFound what="This member" />;

  const self = m.id === me.id;
  const startedLabel = self ? 'My discussions' : 'Discussions started';
  const started = data.threads.filter((t) => t.posts[0].authorId === id).sort((a, b) => lastPost(b) - lastPost(a));
  const joined = popular(data.threads.filter((t) => t.posts[0].authorId !== id && t.posts.some((p) => p.authorId === id)));
  const bothPosted = data.threads.filter((t) => [id, me.id].every((x) => t.posts.some((p) => p.authorId === x)));
  const bothSaw = data.films.filter((f) => myLog(f.id) && viewings.some((v) => v.filmId === f.id));

  return (
    <>
      <div className="member-head">
        <Avatar name={m.name} size="lg" decorative />
        <div><h1 className="h1">{nameOf(id)}</h1>{m.bio && <p>{m.bio}</p>}</div>
      </div>
      <Columns
        side={
          <>
            {!self && (
              <Panel title={`You and ${m.name}`}>
                {bothPosted.length + bothSaw.length === 0 && <p>You have no films in common yet.</p>}
                <ul className="list">
                  {bothPosted.map((t) => <li key={t.id}>You both posted in <Link to={`/discussion/${t.id}`}>{t.title}</Link></li>)}
                  {bothSaw.map((f) => <li key={f.id}>You both saw <Link to={`/film/${f.id}`}>{f.title}</Link></li>)}
                </ul>
              </Panel>
            )}
          </>
        }
      >
        <section className="stack-sm">
          <h2 className="h2">{startedLabel}</h2>
          <ThreadTable key={id} threads={started} label={startedLabel} paginate />
        </section>
        {joined.length > 0 && <section className="stack-sm"><h2 className="h2">Discussions joined</h2><ThreadTable threads={joined} label="Discussions joined" /></section>}
      </Columns>
    </>
  );
}
