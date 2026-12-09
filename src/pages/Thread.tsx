import { Avatar, Button, Card, Chip, Dropdown, IconButton, Textarea } from '@tangible/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Columns, FilmLinks, MemberLink, NotFound, Panel, Poster, useAct, useDetails, useTitle } from '../components';
import { ago, useStore } from '../store';
import type { Post, Thread } from '../types';

/** `to` is the post that this answers, when the layout does not show it. */
type Reply = { post: Post; to?: Post; replies: Reply[] };

/** Replies in time order, at most three deep. Deeper ones sit side by side and say who they answer. */
function arrange(t: Thread): { opener: Post; replies: Reply[] } {
  const [opener, ...rest] = [...t.posts].sort((a, b) => a.at - b.at);
  const byId = new Map(t.posts.map((p) => [p.id, p]));
  const parent = (p: Post) => byId.get(p.replyTo ?? '') ?? opener;
  const answers = (p: Post) => rest.filter((r) => parent(r) === p);
  const under = (p: Post): Post[] => answers(p).flatMap((r) => [r, ...under(r)]);
  const nest = (p: Post, depth: number): Reply[] => (depth < 2
    ? answers(p).map((r) => ({ post: r, replies: nest(r, depth + 1) }))
    : under(p).sort((a, b) => a.at - b.at).map((r) => ({ post: r, to: parent(r) === p ? undefined : parent(r), replies: [] })));
  return { opener, replies: nest(opener, 0) };
}

export function ThreadPage() {
  const { id = '' } = useParams();
  const { thread } = useStore();
  const t = thread(id);
  return t ? <ThreadView key={id} t={t} /> : <NotFound what="This discussion" />;
}

function ThreadView({ t }: { t: Thread }) {
  const { data, film, filmName, nameOf, me, addPost } = useStore();
  const [newId, setNewId] = useState<string>();
  const [newestFirst, setNewestFirst] = useState(false);
  useTitle(t.title);
  useDetails(t.filmIds);

  useEffect(() => {
    if (newId) document.getElementById(`post-${newId}`)?.scrollIntoView({ block: 'center' });
  }, [newId]);

  const { opener, replies } = arrange(t);
  const count = t.posts.length - 1;
  const next = data.threads.filter((x) => x.id !== t.id && x.filmIds.some((f) => t.filmIds.includes(f)));
  const send = (replyTo?: string) => async (body: string) => setNewId(await addPost(t.id, body, replyTo));
  const hint = opener.authorId === me.id ? 'Add to your post…' : `Reply to ${nameOf(opener.authorId)}…`;

  return (
    <>
      <nav className="crumbs" aria-label="Where you are">
        <Link to="/">← Discussions</Link> / <FilmLinks ids={t.filmIds} />
      </nav>
      <Columns
        side={
          <>
            <Panel title={t.filmIds.length > 1 ? 'Films' : 'Film'}>
              <ul className="list">
                {t.filmIds.map((id) => (
                  <li key={id} className="stack-sm">
                    <div>
                      {filmName(id)}
                      {film(id)?.director && <div className="meta">Directed by {film(id)?.director}</div>}
                    </div>
                    <Button href={`#/film/${id}`} variant="outline" theme="secondary" size="sm" label="Open film page" rightIconName="system/arrow-right" className="pill" aria-label={`Open the page of ${filmName(id)}`} />
                  </li>
                ))}
              </ul>
            </Panel>
            {next.length > 0 && (
              <Panel title="Read next">
                <ul className="list">{next.slice(0, 4).map((x) => <li key={x.id}><Link to={`/discussion/${x.id}`}>{x.title}</Link></li>)}</ul>
              </Panel>
            )}
          </>
        }
      >
        <Card as="div" variant="elevated" className="thread">
          <article className="thread__part stack-sm" id={`post-${opener.id}`}>
            <div className="film-head thread-head">
              <div className="thread-head__posters">
                {t.filmIds.map((id) => {
                  const f = film(id);
                  return f?.poster && <Link key={id} to={`/film/${id}`}><Poster film={f} /></Link>;
                })}
              </div>
              <div className="stack-sm">
                <div className="meta post__head"><Chip size="sm" theme="warning">Spoilers</Chip>{ago(opener.at)}</div>
                <h1 className="h1">{t.title}</h1>
                <div><MemberLink id={opener.authorId} avatar /></div>
              </div>
            </div>
            <p className="prose">{opener.body}</p>
          </article>

          <div className="thread__part"><Composer hint={hint} onSend={send()} /></div>

          {count > 0 && (
            <>
              <section className="thread__part stack" aria-label="Replies">
                <div className="title-row meta">
                  <span>{count} {count === 1 ? 'reply' : 'replies'}</span>
                  <Dropdown>
                    <Dropdown.Trigger asChild>
                      <Button variant="ghost" theme="secondary" size="sm" label={`Sort: ${newestFirst ? 'New' : 'Old'}`} rightIconName="system/chevron-down-small" />
                    </Dropdown.Trigger>
                    <Dropdown.Content align="end">
                      <Dropdown.Item onSelect={() => setNewestFirst(false)}>Old first</Dropdown.Item>
                      <Dropdown.Item onSelect={() => setNewestFirst(true)}>New first</Dropdown.Item>
                    </Dropdown.Content>
                  </Dropdown>
                </div>
                {(newestFirst ? [...replies].reverse() : replies).map((r) => <ReplyView key={r.post.id} reply={r} starter={opener.authorId} newId={newId} send={send} />)}
              </section>
              <div className="thread__part"><Composer hint={hint} onSend={send()} /></div>
            </>
          )}
        </Card>
      </Columns>
    </>
  );
}

type Send = (replyTo?: string) => (body: string) => Promise<void>;

const total = (replies: Reply[]): number => replies.reduce((n, r) => n + 1 + total(r.replies), 0);

function ReplyView({ reply: { post: p, to, replies }, starter, newId, send }: { reply: Reply; starter: string; newId?: string; send: Send }) {
  const { nameOf, member, me } = useStore();
  const [answering, setAnswering] = useState(false);
  const [open, setOpen] = useState(true);
  const name = nameOf(p.authorId);
  const hidden = total(replies);
  return (
    <div className="reply">
      <Avatar name={member(p.authorId)?.name ?? '?'} size="sm" decorative />
      {/* The line is a large target for the mouse. Keyboard users have the button below the post. */}
      {replies.length > 0 && open && <button type="button" className="reply__line" tabIndex={-1} aria-hidden title="Hide replies" onClick={() => setOpen(false)} />}
      <div className="stack">
        <article id={`post-${p.id}`} className={`stack-xs${p.id === newId ? ' post--new' : ''}`}>
          <div className="post__head">
            <MemberLink id={p.authorId} />
            <span className="meta">{ago(p.at)}{to && ` · replying to ${to.authorId === me.id ? 'you' : nameOf(to.authorId)}`}</span>
            {p.authorId === starter && <abbr className="meta op" title="Started this discussion">OP</abbr>}
          </div>
          <p className="prose">{p.body}</p>
          <div className="reply__actions">
            <Button variant="link" size="sm" theme="secondary" leftIconName="system/undo" label="Reply" className="reply__button" aria-label={`Reply to ${name}`} aria-expanded={answering} onClick={() => setAnswering(!answering)} />
            {replies.length > 0 && (
              <Button
                variant="link" size="sm" theme="secondary" className="reply__button" aria-expanded={open} onClick={() => setOpen(!open)}
                label={open ? 'Hide replies' : `Show ${hidden} ${hidden === 1 ? 'reply' : 'replies'}`}
              />
            )}
          </div>
          {/* Hidden, not removed, so that a draft is still there when you open it again. */}
          <div hidden={!answering}>
            <Composer focus={answering} hint={p.authorId === me.id ? 'Add to your reply…' : `Reply to ${name}…`} onSend={async (body) => { await send(p.id)(body); setAnswering(false); setOpen(true); }} />
          </div>
        </article>
        {open && replies.map((r) => <ReplyView key={r.post.id} reply={r} starter={starter} newId={newId} send={send} />)}
      </div>
    </div>
  );
}

function Composer({ hint, focus = false, onSend }: { hint: string; focus?: boolean; onSend: (body: string) => Promise<void> }) {
  const { me } = useStore();
  const { busy, act } = useAct('Your reply was not posted. Try again.');
  const [body, setBody] = useState('');
  const [box, setBox] = useState<HTMLTextAreaElement | null>(null);
  useEffect(() => { if (focus) box?.focus(); }, [focus, box]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    if (body.trim()) void act(async () => { await onSend(body); setBody(''); });
  };
  return (
    <form className="composer" onSubmit={send}>
      <Avatar name={me.name} size="sm" decorative />
      <div className="stack-xs">
        <div className="composer__box">
          <Textarea
            ref={setBox} rows={2} autoResize aria-label={hint} placeholder={hint} value={body} onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }}
          />
          <IconButton type="submit" icon="system/send" label="Post reply" theme="primary" variant="solid" shape="circle" disabled={!body.trim()} loading={busy} />
        </div>
        <div className="meta composer__hint">⌘ / Ctrl + Enter to post</div>
      </div>
    </form>
  );
}
