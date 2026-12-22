import type { Thread } from './types';

/** A nested reply goes to its parent author. A top-level reply goes to the opener. */
export function repliesFor(threads: Thread[], memberId: string) {
  return threads.flatMap(thread => {
    const [opener, ...replies] = thread.posts;
    const mine = new Set(thread.posts.filter(p => p.authorId === memberId).map(p => p.id));
    if (!mine.size) return [];
    return replies.flatMap(post => {
      const direct = !!post.replyTo && post.replyTo !== opener.id;
      if (post.authorId === memberId || !mine.has(post.replyTo ?? opener.id)) return [];
      return [{ thread, post, direct }];
    });
  }).sort((a, b) => b.post.at - a.post.at || b.post.id.localeCompare(a.post.id));
}
