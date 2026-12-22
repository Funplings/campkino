import type { Post, Thread } from './types';

/** Case- and accent-insensitive, so "cleo" finds "Cléo". */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Return one result per discussion. The opener is always posts[0], never a matching reply. */
export function searchThreads(threads: Thread[], query: string, filmTitle: (id: string) => string) {
  const keyword = fold(query);
  const matches = (text: string) => fold(text).includes(keyword);
  return threads.flatMap(thread => {
    const [opener] = thread.posts;
    let latest = opener;
    let matchingReply: Post | undefined;
    for (const post of thread.posts) {
      if (post.at >= latest.at) latest = post;
      if (keyword && post !== opener && (!matchingReply || post.at >= matchingReply.at) && matches(post.body)) {
        matchingReply = post;
      }
    }
    if (keyword && !matchingReply && !matches(thread.title) && !matches(opener.body)
      && !matches(thread.person?.name ?? filmTitle(thread.filmId!))) return [];
    return [{ thread, matchingReply, latest }];
  });
}
