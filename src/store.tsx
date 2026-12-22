import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { must, supabase } from './supabase';
import { filmService, type TmdbFilm } from './tmdb';
import type { Matched, FileKind } from './csv';
import { micros, orderPosts } from './discussionVisits';
import type { Category, Subject, Credit, Film, FilmRating, Log, Member, Thread } from './types';

const MIN = 60_000;
const DAY = 86_400_000;
/** TMDB lets us keep its data for 6 months. We copy it again before that. */
const TMDB_DAYS = 150;

export { cleanTags } from './csv';

/** The film on our list that this TMDB film is, if any. */
export const sameFilm = (films: Film[], t: TmdbFilm) =>
  films.find((f) => f.tmdbId === t.tmdbId);

/** Reads every row. The server sends 1000 at a time. */
async function rows(table: string, columns: string, where: Record<string, string> = {}): Promise<any[]> {
  const all: any[] = [];
  for (;;) {
    let query = supabase.from(table).select(columns).range(all.length, all.length + 999);
    query = table === 'film_ratings' ? query.order('film_id').order('member_id') : query.order('id');
    for (const [column, value] of Object.entries(where)) query = query.eq(column, value);
    const page = await must(query);
    all.push(...page);
    if (page.length < 1000) return all;
  }
}

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const languages = new Intl.DisplayNames(['en'], { type: 'language' });
function toFilm(r: any): Film {
  const credits: Credit[] = r.credits ?? [];
  const directors = credits.filter(c => c.kind === 'crew' && c.role === 'Director');
  const cast = credits.filter(c => c.kind === 'cast').map(c => c.name);
  const legacy = r.legacy_facts;
  return {
    id: r.id, title: r.title, year: r.year, poster: r.poster ?? undefined, credits,
    director: directors.map(c => c.name).join(', ') || legacy?.director, cast: legacy?.cast ?? [...new Set(cast)],
    tmdbId: r.tmdb_id ?? undefined, tmdbAt: r.tmdb_at ? Date.parse(r.tmdb_at) : undefined,
    tmdbCheckedAt: r.tmdb_checked_at ? Date.parse(r.tmdb_checked_at) : undefined,
    genres: r.genre_ids ? r.genre_names ?? [] : undefined,
    country: r.country_codes?.length ? regions.of(r.country_codes[0]) : legacy?.country,
    language: r.language_code && r.language_code !== 'xx' ? languages.of(r.language_code) : legacy?.language,
    runtime: r.runtime ?? undefined,
  };
}
const toLog = (r: any): Log => {
  const mine = [r.private_notes ?? []].flat()[0];
  const source = [r.import_details ?? []].flat()[0];
  return {
    id: r.id, memberId: r.member_id, filmId: r.film_id, date: r.seen_on, createdAt: r.created_at,
    letterboxdUri: source?.letterboxd_uri ?? undefined, score: r.score ?? undefined,
    note: mine?.body ?? '', tags: mine?.tags ?? [],
  };
};

const loadFilms = async () => (await rows('film_catalog', '*')).map(toFilm);
const loadMine = async (me: string) => (await rows('viewings', '*, private_notes(body, tags), import_details(letterboxd_uri)', { member_id: me })).map(toLog);
async function loadTalk() {
  const [members, threads, ratings] = await Promise.all([
    rows('members', 'id, name, bio, owner, favorite_1, favorite_2, favorite_3, favorite_4'),
    rows('threads', 'id, title, title_spoiler, category, film_id, person:people(id,name,profile), opening_post_id, posts!posts_thread_id_fkey(id, author_id, body, reply_to, created_at)'),
    rows('film_ratings', '*'),
  ]);
  return {
    members: members.map((m): Member => ({
      id: m.id, name: m.name, bio: m.bio, owner: m.owner,
      favorites: [m.favorite_1, m.favorite_2, m.favorite_3, m.favorite_4],
    })),
    ratings: ratings.map((r): FilmRating => ({ memberId: r.member_id, filmId: r.film_id, score: r.score })),
    threads: threads.filter((t) => t.posts.length).map((t): Thread => ({
      id: t.id, title: t.title, titleSpoiler: t.title_spoiler,
      category: t.category, ...(t.person ? { person: t.person } : { filmId: t.film_id }),
      posts: orderPosts(t.opening_post_id, t.posts.map((p: any) => ({
        id: p.id, authorId: p.author_id ?? '', at: Date.parse(p.created_at), micros: micros(p.created_at),
        body: p.body, replyTo: p.reply_to ?? undefined,
      }))),
    })),
  };
}

export const newest = (a: Log, b: Log) =>
  (b.date ?? '').localeCompare(a.date ?? '') || (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || b.id.localeCompare(a.id);

type Loaded = { films: Film[]; logs: Log[]; members: Member[]; ratings: FilmRating[]; threads: Thread[] };
export type Where = { film_id: string } | { member_id: string };

/** Everything that changes data. Each one throws when the server refuses or is not available. See useAct. */
export type Actions = {
  addTmdbFilm: (tmdbId: number) => Promise<string>;
  /** Adds the director, poster, genres, country, language, runtime and cast. */
  addDetails: (filmId: string) => Promise<unknown>;
  saveLog: (input: { id?: string; filmId: string; date: string | null; note: string; tags: string[] }, rating?: number | null) => Promise<string>;
  /** Each discussion belongs to one film. */
  addThread: (title: string, subject: Subject, body: string, titleSpoiler: boolean, category: Category) => Promise<string>;
  moveThread: (id: string, destination: Category) => Promise<void>;
  addPost: (threadId: string, body: string, replyTo?: string) => Promise<string>;
  /** Adds viewings that you did not log yet. Returns how many were new. */
  importLogs: (entries: Matched[], kind: FileKind, total: number) => Promise<number>;
  undoImport?: (batch: string) => Promise<number>;
  saveProfile: (bio: string, favorites: (string | null)[]) => Promise<void>;
  /** Who saw this film, or what this person saw. */
  viewings: (where: Where) => Promise<Log[]>;
  /** Only in the demo. */
  demo?: { viewAs: (id: string) => void; reset: () => () => void };
};

/** Everything that reads data. */
export function views(data: Loaded, me: Member) {
  const film = (id: string) => data.films.find((f) => f.id === id);
  const member = (id: string) => data.members.find((m) => m.id === id);
  const lastPost = (t: Thread) => Math.max(...t.posts.map((p) => p.at));
  return {
    data, me, film, member, lastPost,
    thread: (id: string) => data.threads.find((t) => t.id === id),
    myRating: (filmId: string) => data.ratings.find(r => r.memberId === me.id && r.filmId === filmId)?.score,
    nameOf: (id: string) => (id === me.id ? 'You' : member(id)?.name ?? 'Former member'),
    filmName: (id: string) => { const f = film(id); return f ? `${f.title} (${f.year})` : 'Unknown film'; },
    /** My last viewing of this film. */
    myLog: (filmId: string) => data.logs.find((l) => l.filmId === filmId),
    /** My tags, with the one I use most first. */
    myTags: () => {
      const count = new Map<string, number>();
      for (const t of data.logs.flatMap((l) => l.tags)) count.set(t, (count.get(t) ?? 0) + 1);
      return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || a.localeCompare(b));
    },
    threadsFor: (filmId: string) => data.threads.filter((t) => t.filmId === filmId).sort((a, b) => lastPost(b) - lastPost(a)),
    /** Trending films = how many different people posted about them in the last week, then the latest post. No other numbers. */
    trending: (limit: number) => {
      const scores = new Map<string, { people: Set<string>; last: number }>();
      for (const t of data.threads) {
        if (t.filmId) {
          const id = t.filmId;
          const s = scores.get(id) ?? { people: new Set<string>(), last: 0 };
          for (const p of t.posts) {
            if (Date.now() - p.at < 7 * DAY) s.people.add(p.authorId);
            s.last = Math.max(s.last, p.at);
          }
          scores.set(id, s);
        }
      }
      return [...scores]
        .sort(([, a], [, b]) => b.people.size - a.people.size || b.last - a.last)
        .map(([id]) => film(id)).filter((f): f is Film => !!f).slice(0, limit);
    },
    /** Popular = how many different people posted in the last week, then the latest post. No votes, and reply counts don't matter. */
    popular: (list: Thread[]) => {
      const people = (t: Thread) => new Set(t.posts.filter((p) => Date.now() - p.at < 7 * DAY).map((p) => p.authorId)).size;
      return [...list].sort((a, b) => people(b) - people(a) || lastPost(b) - lastPost(a));
    },
  };
}

function useActions(me: Member): Actions {
  const cache = useQueryClient();
  return useMemo(() => {
    const reload = (...keys: string[]) => Promise.all(keys.map((k) => cache.invalidateQueries({ queryKey: [k] })));
    const askFilmService = async (ask: { tmdbId: number } | { filmId: string }) => {
      const f = toFilm(await filmService<any>(ask));
      cache.setQueryData<Film[]>(['films'], (list = []) => [...list.filter((x) => x.id !== f.id), f]);
      return f.id;
    };
    return {
      addTmdbFilm: (tmdbId) => askFilmService({ tmdbId }),
      addDetails: (filmId) => askFilmService({ filmId }),
      saveLog: async (input, rating) => {
        const args = {
          viewing_id: input.id ?? crypto.randomUUID(), film_id: input.filmId, seen_on: input.date, note: input.note, tags: input.tags,
        };
        await must(rating === undefined
          ? supabase.rpc('save_viewing', args)
          : supabase.rpc('save_rated_viewing', { ...args, rating }));
        await reload('mine', 'talk', 'viewings');
        return args.viewing_id;
      },
      addThread: async (title, subject, body, titleSpoiler, category) => {
        const id = crypto.randomUUID();
        await must(supabase.rpc('start_thread', { thread_id: id, title, film_id: subject.filmId, person_id: subject.person?.id, category, body, title_spoiler: titleSpoiler }));
        await reload('talk');
        return id;
      },
      moveThread: async (target, destination) => {
        await must(supabase.rpc('move_thread', { target, destination }));
        await reload('talk');
      },
      addPost: async (threadId, body, replyTo) => {
        const id = crypto.randomUUID();
        await must(supabase.from('posts').insert({ id, thread_id: threadId, body: body.trim(), reply_to: replyTo }));
        await reload('talk');
        return id;
      },
      importLogs: async (entries, file_kind, total_rows) => {
        const added = await must(supabase.rpc('import_viewings', { entries, file_kind, total_rows }));
        await reload('films', 'mine', 'viewings', 'imports');
        return added;
      },
      undoImport: async (batch) => {
        const removed = await must(supabase.rpc('undo_import', { batch }));
        await reload('mine', 'talk', 'viewings', 'imports');
        return removed;
      },
      saveProfile: async (bio, favorites) => {
        await must(supabase.from('members').update({
          bio: bio.trim(),
          favorite_1: favorites[0] ?? null, favorite_2: favorites[1] ?? null,
          favorite_3: favorites[2] ?? null, favorite_4: favorites[3] ?? null,
        }).eq('id', me.id));
        await reload('talk');
      },
      viewings: async (where) => (await rows('viewings', '*', where)).map(toLog),
    };
  }, [cache, me.id]);
}

export const StoreContext = createContext<(ReturnType<typeof views> & Actions) | null>(null);

function Ready({ data, me, children }: { data: Loaded; me: Member; children: ReactNode }) {
  const actions = useActions(me);
  const value = useMemo(() => ({ ...views(data, me), ...actions }), [data, me, actions]);
  const { addDetails } = actions;
  useEffect(() => {
    let stop = false;
    void (async () => {
      for (const f of data.films.filter((x) => x.tmdbId && x.tmdbAt && Date.now() - x.tmdbAt > TMDB_DAYS * DAY && Date.now() - (x.tmdbCheckedAt ?? 0) > DAY).slice(0, 20)) {
        if (!stop) await addDetails(f.id).catch(() => undefined);
      }
    })();
    return () => { stop = true; };
    // Once per visit is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

/** Loads the site for the person who signed in. `newcomer` shows when that person has no profile yet. */
export function StoreProvider({ userId, newcomer, failed, children }: {
  userId: string; newcomer: ReactNode; failed: (retry: () => void) => ReactNode; children: ReactNode;
}) {
  const cache = useQueryClient();
  const films = useQuery({ queryKey: ['films'], queryFn: loadFilms, staleTime: 30 * MIN });
  const talk = useQuery({ queryKey: ['talk'], queryFn: loadTalk, refetchInterval: 2 * MIN });
  const mine = useQuery({ queryKey: ['mine', userId], queryFn: () => loadMine(userId) });

  // Someone may start a thread about a film that was added after we loaded the list.
  const missing = useMemo(() => {
    const known = new Set(films.data?.map((f) => f.id));
    return talk.data && films.data
      ? [...talk.data.threads.flatMap(t => t.filmId ?? []), ...talk.data.members.flatMap(m => m.favorites?.filter(id => id !== null) ?? [])].filter((id) => !known.has(id)).join()
      : '';
  }, [films.data, talk.data]);
  useEffect(() => { if (missing) void cache.invalidateQueries({ queryKey: ['films'] }); }, [missing, cache]);

  const data = useMemo(
    () => (films.data && talk.data && mine.data ? { films: films.data, logs: [...mine.data].sort(newest), ...talk.data } : undefined),
    [films.data, talk.data, mine.data],
  );
  if (data) {
    const me = data.members.find((m) => m.id === userId);
    return me ? <Ready data={data} me={me}>{children}</Ready> : newcomer;
  }
  if ([films, talk, mine].some((q) => q.isError)) return failed(() => void cache.refetchQueries());
  return null;
}

export function useStore() {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore needs StoreProvider');
  return value;
}

/** Who saw this film, or what this person saw. Newest first. */
function useViewingsQuery(where: Where) {
  const { me, viewings } = useStore();
  return useQuery({ queryKey: ['viewings', me.id, where], queryFn: async () => (await viewings(where)).sort(newest) });
}

export function useViewings(where: Where) {
  return useViewingsQuery(where).data ?? [];
}

export function useFilmViewings(filmId: string) {
  const { data } = useStore();
  const query = useViewingsQuery({ film_id: filmId });
  // Logs are newest first. Older ratings may have no corresponding diary entry.
  const latest = new Map<string, string | null | undefined>();
  for (const log of query.data ?? []) {
    if (!latest.has(log.memberId)) latest.set(log.memberId, log.date);
  }
  for (const rating of data.ratings) {
    if (rating.filmId === filmId && !latest.has(rating.memberId)) latest.set(rating.memberId, undefined);
  }
  return {
    viewers: Array.from(latest, ([memberId, date]) => ({ memberId, date })),
    logCount: query.data?.length,
    isError: query.isError,
  };
}

export const isoDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const toDate = (iso: string) => new Date(`${iso}T12:00:00`);
export const today = () => isoDay(Date.now());

/** "Fri, Jan 2, 2026, 8:06 AM" */
export const dateTime = (t: number) =>
  new Date(t).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function ago(t: number, inline = false) {
  const phrase = (text: string) => inline ? text : text[0].toUpperCase() + text.slice(1);
  const min = Math.round((Date.now() - t) / 60_000);
  if (min < 1) return phrase('just now');
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? '1 hour ago' : `${h} hours ago`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? phrase('yesterday') : `${d} days ago`;
  if (d < 31) { const w = Math.round(d / 7); return w === 1 ? phrase('last week') : `${w} weeks ago`; }
  if (d < 365) { const m = Math.max(1, Math.round(d / 30)); return m === 1 ? phrase('last month') : `${m} months ago`; }
  return (inline ? 'in ' : '') + new Date(t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

/** "Saw it ..." wording for a viewing date. */
export function sawWhen(iso: string) {
  const days = Math.round((toDate(today()).getTime() - toDate(iso).getTime()) / DAY);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 60) return `on ${toDate(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  return `in ${toDate(iso).getFullYear()}`;
}
