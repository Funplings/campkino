import type { Thread } from './types';

// Only opaque thread IDs and the latest post time at opening. Never titles, text or drafts.
const key = (memberId: string) => 'campkino:visits:' + memberId;
const limit = 100;

export function readVisits(memberId: string): Map<string, number> {
  try {
    const entries = JSON.parse(localStorage.getItem(key(memberId)) ?? '[]');
    return new Map(entries.slice(-limit).filter((entry: unknown) =>
      Array.isArray(entry) && typeof entry[0] === 'string' && Number.isFinite(entry[1])));
  } catch {
    return new Map();
  }
}

export function rememberVisit(memberId: string, threadId: string, latest: number) {
  const visits = readVisits(memberId);
  const previous = visits.get(threadId) ?? 0;
  // An older tab should never move the marker backwards.
  visits.delete(threadId);
  visits.set(threadId, Math.max(previous, latest));
  try {
    localStorage.setItem(key(memberId), JSON.stringify([...visits].slice(-limit)));
  } catch { /* Browsing still works when local storage is unavailable. */ }
}

export function newReplies(thread: Thread, memberId: string, since?: number) {
  if (since === undefined) return [];
  return thread.posts.filter((post, index) => index > 0 && post.at > since && post.authorId !== memberId)
    .sort((a, b) => a.at - b.at);
}
