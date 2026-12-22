import { Button, IconButton, SegmentedControl } from '@tangible/ui';
import { useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CategoryChip, useDetails, useFocusRescue, useTitle } from '../components';
import { ago, dateTime, useStore } from '../store';
import { posterUrl } from '../tmdb';
import { DiscussionText } from '../DiscussionText';
import type { Post, Thread } from '../types';
import { useActivity, useFollowing } from '../useActivity';
import './Activity.css';

export function FollowButton({ id }: { id: string }) {
  const { followed, busy, loading, failed, toggle, retry } = useFollowing();
  const saved = followed.has(id);
  return (
    <Button variant="outline" size="sm" disabled={loading || busy} focusableWhenDisabled
      // The label says the state ("Following"), so no aria-pressed: both would announce it twice.
      leftIconName={saved ? 'bookmark-solid' : 'bookmark'}
      label={failed ? 'Retry' : saved ? 'Following' : 'Follow'}
      title={saved ? 'Unfollow discussion' : 'Follow discussion'}
      onClick={() => failed ? retry() : toggle(id)} />
  );
}

function DiscussionItem({ thread, reply, action, fresh, at, children }: {
  thread: Thread; reply?: Post; action: string; fresh?: boolean; at: number; children?: ReactNode;
}) {
  const { film, filmName } = useStore();
  const movie = thread.filmId ? film(thread.filmId) : undefined;
  const link = '/discussion/' + thread.id + (reply ? '?reply=' + encodeURIComponent(reply.id) : '');
  return (
    <li className="activity-row" data-unread={fresh || undefined}>
      <div className="activity-entry">
        <Link className="activity-link" to={link}>
          <span className="activity-poster" aria-hidden>
            {thread.person?.profile ? <img src={posterUrl(thread.person.profile)} alt="" /> : movie?.poster ? <img src={posterUrl(movie.poster, 92)} alt="" loading="lazy" /> : movie?.year}
          </span>
          <span className="activity-copy">
            {reply && <span className="activity-action">{action}{fresh && <> <strong>New</strong></>}</span>}
            <span className="activity-title">{thread.titleSpoiler ? 'Title hidden (spoilers)' : thread.title}</span>
            <span className="meta row"><CategoryChip category={thread.category} />{thread.person?.name ?? filmName(thread.filmId!)}</span>
            {!reply && <span className="meta">{action}</span>}
          </span>
          <time className="meta" dateTime={new Date(at).toISOString()} title={dateTime(at)}>{ago(at)}</time>
        </Link>
        {reply && <div className="activity-reply"><DiscussionText body={reply.body} /></div>}
      </div>
      {children}
    </li>
  );
}

function More({ onMore }: { onMore: () => void }) {
  return <Button variant="outline" label="Show more" size="sm" onClick={onMore} />;
}

export function Activity() {
  useTitle('Activity');
  const { items, unread, loading, failed, busy, retry, markRead } = useActivity();
  const { nameOf } = useStore();
  const [params, setParams] = useSearchParams();
  const onlyNew = params.get('filter') !== 'all';
  const [limit, setLimit] = useState(10);
  const list = onlyNew ? items.filter(item => unread.has(item.post.id)) : items;
  const visible = list.slice(0, limit);
  useDetails(visible.flatMap(({ thread }) => thread.filmId ?? []));
  const rescue = useFocusRescue();
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  return (
    <div className="activity-page stack">
      <h1 className="h1 browse-title" ref={heading}>Activity</h1>
      <div className="title-row">
        <SegmentedControl aria-label="Filter activity" size="sm" variant="outline"
          value={onlyNew ? 'unread' : 'all'} onValueChange={value => {
            setLimit(10);
            setParams(value === 'all' ? { filter: 'all' } : {}, { replace: true });
          }}>
          <SegmentedControl.Item value="unread">Unread</SegmentedControl.Item>
          <SegmentedControl.Item value="all">All</SegmentedControl.Item>
        </SegmentedControl>
        {!loading && !failed && unread.size > 0 &&
          <Button variant="link" size="sm" label="Mark all as read" loading={busy}
            onClick={() => { rescue(() => [heading.current]); markRead([...unread]); }} />}
      </div>
      {loading ? <p role="status">Loading replies…</p> : failed ?
        <Button variant="outline" onClick={retry} label="Retry loading replies" /> :
        !list.length ? <p role="status">{onlyNew ? 'You’re all caught up.' : 'Replies to your discussions and comments will appear here.'}</p> :
        <ul className="activity-list" aria-label="Replies to you" ref={rows}>
          {visible.map(({ post, thread, direct }) => (
            <DiscussionItem key={post.id} thread={thread} reply={post} at={post.at} fresh={unread.has(post.id)}
              action={nameOf(post.authorId) + (direct ? ' replied to your comment' : ' replied to your discussion')} />
          ))}
        </ul>}
      {list.length > limit && <More onMore={() => {
        // The last page removes Show more: go on from the first new reply.
        rescue(() => [rows.current?.querySelectorAll('.activity-link')[limit], heading.current]);
        setLimit(limit + 10);
      }} />}
    </div>
  );
}

export function Following() {
  useTitle('Following');
  const { data, lastPost } = useStore();
  const { followed, loading, failed, retry, busy, toggle } = useFollowing();
  const [limit, setLimit] = useState(10);
  const threads = data.threads.filter(t => followed.has(t.id)).sort((a, b) => lastPost(b) - lastPost(a));
  const visible = threads.slice(0, limit);
  useDetails(visible.flatMap(t => t.filmId ?? []));
  const rescue = useFocusRescue();
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  return (
    <div className="activity-page stack">
      <h1 className="h1 browse-title" ref={heading}>Following</h1>
      {loading ? <p role="status">Loading discussions…</p> : failed ?
        <Button variant="outline" onClick={retry} label="Retry loading discussions" /> :
        !threads.length ? <p>Choose Follow on a <Link to="/">discussion</Link> to save it here.</p> :
        <ul className="activity-list" aria-label="Followed discussions" ref={rows}>
          {visible.map((thread, i) => {
            const count = thread.posts.length - 1;
            return (
              <DiscussionItem key={thread.id} thread={thread} at={lastPost(thread)}
                action={count === 1 ? '1 reply' : `${count} replies`}>
                <IconButton variant="ghost" icon="bookmark-solid" label="Unfollow discussion" showTooltip
                  disabled={busy} focusableWhenDisabled onClick={() => {
                    // The row goes: the next row's Unfollow, else the one before, else the heading.
                    rescue(() => { const left = rows.current?.querySelectorAll('button') ?? []; return [left[i], left[i - 1], heading.current]; });
                    toggle(thread.id);
                  }} />
              </DiscussionItem>
            );
          })}
        </ul>}
      {threads.length > limit && <More onMore={() => {
        rescue(() => [rows.current?.querySelectorAll('.activity-link')[limit], heading.current]);
        setLimit(limit + 10);
      }} />}
    </div>
  );
}
