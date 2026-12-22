import { Avatar, Button, Card, Dropdown, IconButton, Textarea, useToast } from '@tangible/ui';
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type Dispatch, type FormEvent, type MouseEvent, type SetStateAction } from 'react';
import { Link, useLocation, useNavigationType, useParams } from 'react-router-dom';
import { FilmLinks, MemberLink, NotFound, Poster, useAct, useDetails, useTitle } from '../components';
import { ago, dateTime, useStore } from '../store';
import type { Post, Thread } from '../types';
import { rememberVisit } from '../discussionVisits';
import { lengthError } from '../textLimits';
import { useUnsavedChanges } from '../useUnsavedChanges';
import './Thread.css';

// Count dirty composers without sending draft text up the tree on each keystroke.
const DraftCount = createContext<Dispatch<SetStateAction<number>>>(() => {});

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
  const { film, addPost, lastPost, me } = useStore();
  // Snapshot on opening only. A background refresh is not another visit.
  const [openedAt] = useState(() => lastPost(t));
  useEffect(() => { rememberVisit(me.id, t.id, openedAt); }, [me.id, t.id, openedAt]);
  const { search, key } = useLocation();
  const navigation = useNavigationType();
  const [targetId, setTargetId] = useState<string>();
  const [newestFirst, setNewestFirst] = useState(false);
  const [drafts, setDrafts] = useState(0);
  const { warning } = useUnsavedChanges(drafts > 0, 'Leaving now will discard your unfinished replies.', true);
  const composer = useRef<HTMLDivElement>(null);
  useTitle(t.title);
  useDetails(t.filmIds);

  useEffect(() => {
    // Honor Back/Forward after the reader scrolled away from the linked reply.
    // A freshly opened permalink has the initial history key and no saved scroll.
    const returning = navigation === 'POP' && (key !== 'default' || window.scrollY > 0);
    setTargetId(returning ? undefined : new URLSearchParams(search).get('reply') || undefined);
  }, [search, key, navigation]);

  // Let the route reset its scroll position and collapsed parents reopen first.
  useEffect(() => {
    if (!targetId) return;
    const frame = requestAnimationFrame(() => {
      const post = document.getElementById(`post-${targetId}`);
      post?.focus({ preventScroll: true });
      post?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [targetId, key]);

  const { opener, replies } = useMemo(() => arrange(t), [t]);
  const count = t.posts.length - 1;
  const send = (replyTo?: string) => async (body: string) => setTargetId(await addPost(t.id, body, replyTo));

  return (
    <div className="discussion-page stack">
      <nav className="crumbs" aria-label="Where you are">
        <Link to="/">← Discussions</Link> / <FilmLinks ids={t.filmIds} />
      </nav>
      {warning}
      <DraftCount value={setDrafts}>
        <Card as="div" variant="elevated" className="thread">
          <article className="thread__part stack-sm" id={`post-${opener.id}`}>
            <div className="thread-head">
              <div className="thread-head__posters">
                {t.filmIds.map((id) => {
                  const f = film(id);
                  return f?.poster && <Link key={id} to={`/film/${id}`}><Poster film={f} /></Link>;
                })}
              </div>
              <div className="stack-sm">
                <h1 className="h1">{t.title}</h1>
                <div className="thread-head__byline">
                  <MemberLink id={opener.authorId} avatar />
                  <time className="meta" dateTime={new Date(opener.at).toISOString()} title={dateTime(opener.at)}>{ago(opener.at)}</time>
                </div>
              </div>
            </div>
            <p className="prose">{opener.body}</p>
            {count > 0 && (
              <div>
                <Button variant="link" size="sm" theme="secondary" className="reply__button" label="Reply"
                  leftIconName="undo" aria-label="Reply to discussion"
                  onClick={() => composer.current?.querySelector('textarea')?.focus()} />
              </div>
            )}
          </article>

          {count > 0 && (
            <section className="thread__part stack" aria-label="Replies">
              <div className="title-row meta">
                <span>{count} {count === 1 ? 'reply' : 'replies'}</span>
                <Dropdown>
                  <Dropdown.Trigger asChild>
                    <Button variant="ghost" theme="secondary" size="sm" label={`Sort: ${newestFirst ? 'New' : 'Old'}`} rightIconName="chevron-down-small" />
                  </Dropdown.Trigger>
                  <Dropdown.Content align="end">
                    <Dropdown.Item onSelect={() => setNewestFirst(false)}>Old first</Dropdown.Item>
                    <Dropdown.Item onSelect={() => setNewestFirst(true)}>New first</Dropdown.Item>
                  </Dropdown.Content>
                </Dropdown>
              </div>
              {(newestFirst ? [...replies].reverse() : replies).map((r) => <ReplyView key={r.post.id} reply={r} starter={opener.authorId} targetId={targetId} send={send} />)}
            </section>
          )}
          <div ref={composer} className="thread__part"><Composer onSend={send()} /></div>
        </Card>
      </DraftCount>
    </div>
  );
}

type Send = (replyTo?: string) => (body: string) => Promise<void>;

const total = (replies: Reply[]): number => replies.reduce((n, r) => n + 1 + total(r.replies), 0);

function ReplyLink({ id, name }: { id: string; name: string }) {
  const { toast } = useToast();
  const { pathname } = useLocation();
  // Keep only the discussion and reply. The page URL may still carry sign-in parameters.
  const href = `${location.origin}${location.pathname}#${pathname}?reply=${encodeURIComponent(id)}`;
  const copy = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    try {
      await navigator.clipboard.writeText(href);
      toast({ theme: 'success', title: 'Reply link copied' });
    } catch {
      toast({ theme: 'danger', title: 'Copy the link by right-clicking or holding the link icon.' });
    }
  };
  return (
    <IconButton icon="link" href={href} className="reply__link" title="Copy link to reply"
      label={`Copy link to reply by ${name}`} onClick={copy} />
  );
}

function ReplyView({ reply: { post: p, to, replies }, starter, targetId, send }: { reply: Reply; starter: string; targetId?: string; send: Send }) {
  const { nameOf, member, me } = useStore();
  const [editor, setEditor] = useState<'open' | 'hidden'>();
  const answering = editor === 'open';
  const [open, setOpen] = useState(true);
  const children = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (targetId && children.current?.contains(document.getElementById(`post-${targetId}`))) setOpen(true);
  }, [targetId]);
  const name = nameOf(p.authorId);
  const hidden = total(replies);
  return (
    <div className="reply">
      <Avatar name={member(p.authorId)?.name ?? '?'} size="sm" decorative />
      {/* The line is a large target for the mouse. Keyboard users have the button below the post. */}
      {replies.length > 0 && open && <button type="button" className="reply__line" tabIndex={-1} aria-hidden title="Hide replies" onClick={() => setOpen(false)} />}
      <div className="stack">
        <article tabIndex={-1} id={`post-${p.id}`} className={`stack-xs${p.id === targetId ? ' post--new' : ''}`}>
          <div className="post__head">
            <MemberLink id={p.authorId} />
            <span className="meta">
              {ago(p.at)}
              {to && <>, <Link to={`?reply=${encodeURIComponent(to.id)}`}>replying to {to.authorId === me.id ? 'you' : nameOf(to.authorId)}</Link></>}
            </span>
            {p.authorId === starter && <abbr className="meta op" title="Started this discussion">OP</abbr>}
            <ReplyLink id={p.id} name={name} />
          </div>
          <p className="prose">{p.body}</p>
          <div className="reply__actions">
            <Button variant="link" size="sm" theme="secondary" leftIconName="undo" label="Reply" className="reply__button" aria-label={`Reply to ${name}`} aria-expanded={answering} onClick={() => setEditor(answering ? 'hidden' : 'open')} />
            {replies.length > 0 && (
              <Button
                variant="link" size="sm" theme="secondary" className="reply__button" aria-expanded={open} onClick={() => setOpen(!open)}
                label={open ? 'Hide replies' : `Show ${hidden} ${hidden === 1 ? 'reply' : 'replies'}`}
              />
            )}
          </div>
          {/* Mount on demand, then preserve drafts while the editor is hidden. */}
          {editor && (
            <div hidden={!answering}>
              <Composer focus={answering} label={`Reply to ${name}`} onSend={async (body) => {
                await send(p.id)(body);
                setEditor(undefined);
                setOpen(true);
              }} />
            </div>
          )}
        </article>
        {replies.length > 0 && (
          <div hidden={!open} ref={children}>
            <div className="stack">
              {replies.map((r) => <ReplyView key={r.post.id} reply={r} starter={starter} targetId={targetId} send={send} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Composer({ label = 'Reply', focus = false, onSend }: { label?: string; focus?: boolean; onSend: (body: string) => Promise<void> }) {
  const { me } = useStore();
  const { busy, act } = useAct('Your reply was not posted. Try again.');
  const [body, setBody] = useState('');
  const setDrafts = useContext(DraftCount);
  const dirty = !!body.trim();
  const error = lengthError(body, 'reply');
  const errorId = useId();
  useEffect(() => {
    if (!dirty) return;
    setDrafts(n => n + 1);
    return () => setDrafts(n => n - 1);
  }, [dirty, setDrafts]);
  const [box, setBox] = useState<HTMLTextAreaElement | null>(null);
  useEffect(() => { if (focus) box?.focus(); }, [focus, box]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    if (dirty && !error) void act(async () => { await onSend(body.trim()); setBody(''); });
  };
  return (
    <form className="composer" onSubmit={send}>
      <Avatar name={me.name} size="sm" decorative />
      <div className="stack-xs">
        <Textarea
          ref={setBox} readOnly={busy} rows={2} autoResize placeholder="Write a reply…" aria-label={label} value={body} onChange={(e) => setBody(e.target.value)}
          aria-invalid={!!error} aria-describedby={error ? errorId : undefined}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }}
        />
        {error && <span id={errorId} role="alert" className="meta">{error}</span>}
        <IconButton type="submit" icon="send-solid" label="Post reply" size="sm" theme="primary" variant="solid" shape="circle" disabled={!dirty || !!error} loading={busy} />
      </div>
    </form>
  );
}
