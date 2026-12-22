/** `id` is ours, so threads survive if TMDB goes away. `tmdbAt` is when we last copied from TMDB, which allows 6 months. */
export type Film = {
  id: string; title: string; year: number; director?: string; tmdbId?: number; poster?: string; tmdbAt?: number;
  /** From TMDB, for the filters on the Films page. Missing until the film service has copied them. */
  genres?: string[]; country?: string; language?: string; runtime?: number; cast?: string[];
};

/** A film that TMDB knows and that we have not copied everything for yet. */
export const needsDetails = (f: Film) => !f.tmdbAt || (!!f.tmdbId && !f.genres);
export type Member = { id: string; name: string; bio: string; owner: boolean; favorites?: (string | null)[] };
/** One viewing. `note` and `tags` are private: the database gives them to nobody but their author, so they are empty for other people. */
export type Log = { id: string; memberId: string; filmId: string; date: string; createdAt?: string; score?: number; note: string; tags: string[] };
export type FilmRating = { memberId: string; filmId: string; score: number };
/** `authorId` is empty when the author left. */
export type Post = { id: string; authorId: string; at: number; body: string; replyTo?: string };
/** posts[0] is the opening post. */
export type Thread = { id: string; title: string; titleSpoiler: boolean; filmIds: string[]; posts: Post[] };
