import type { Post, Thread } from './types';

// Preserve Postgres precision even when two posts share a JavaScript millisecond.
export const micros = (iso: string) => Date.parse(iso) * 1000 + Number((iso.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0').slice(3, 6));
export const postTime = (p: Post) => p.micros ?? p.at * 1000;

export function orderPosts(opener: string, posts: Post[]) {
  return posts.sort((a, b) => Number(b.id === opener) - Number(a.id === opener)
    || postTime(a) - postTime(b) || a.id.localeCompare(b.id));
}

export function newReplies(thread: Thread, memberId: string, since?: number) {
  if (since === undefined) return [];
  return thread.posts.filter((post, index) => index > 0 && postTime(post) > since && post.authorId !== memberId)
    .sort((a, b) => postTime(a) - postTime(b));
}

// One-time upgrade of browser-only visits. A visit is capped at the newest
// post in the old snapshot. Never advance over an existing server receipt.
export function legacyVisits(raw: string, threads: Thread[], reads: Map<string, number>) {
  const old = new Map<string, number>(JSON.parse(raw));
  return threads.flatMap(thread => {
    const at = old.get(thread.id);
    if (reads.has(thread.id) || !at || !Number.isFinite(at)) return [];
    return thread.posts.filter(p => p.at <= at).at(-1)?.id ?? [];
  });
}
