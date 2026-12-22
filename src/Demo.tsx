import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { makeSeed } from './sample-data';
import { newest, StoreContext, views, type Actions } from './store';
import { filmService } from './tmdb';
import type { Film, FilmRating, Log, Member, Thread } from './types';

/** The whole site with sample data, in this browser only. No sign-in and no server. */
type Data = { films: Film[]; members: Omit<Member, 'owner'>[]; logs: Log[]; legacyRatings?: FilmRating[]; threads: Thread[]; meId: string };

const KEY = 'film-forum-v1';
const OWNER = 'you';
const uid = () => Math.random().toString(36).slice(2, 10);

function load(): Data {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      const { ratings = [], ...data } = JSON.parse(saved) as Data & { ratings?: FilmRating[] };
      // Migrate the old single score to the newest viewing once.
      const ordered = [...data.logs].sort(newest);
      for (const rating of ratings) {
        const log = ordered.find(l => l.memberId === rating.memberId && l.filmId === rating.filmId);
        if (log) log.score = rating.score;
        else (data.legacyRatings ??= []).push(rating);
      }
      // Saved before there were tags.
      const sample = new Map(makeSeed().logs.map((l) => [l.id, l.tags]));
      return {
        ...data,
        logs: data.logs.map((l) => ({ ...l, tags: l.tags ?? sample.get(l.id) ?? [] })),
        // Saved when a discussion could have more than one film. Now each one belongs to its first film.
        threads: data.threads.map(t => {
          const old = t as Thread & { filmIds?: string[] };
          const subject = t.person ? { person: t.person } : { filmId: t.filmId ?? old.filmIds![0] };
          return { id: t.id, title: t.title, posts: t.posts, titleSpoiler: t.titleSpoiler ?? false,
            category: t.category ?? 'casual', ...subject };
        }),
      };
    }
  } catch { /* unreadable storage: start from the sample data */ }
  return makeSeed();
}

/** The film service's genres, country, language, runtime and cast, as a Film has them. */
const facts = (t: any): Partial<Film> => ({
  genres: t.genres ?? undefined, country: t.country ?? undefined, language: t.language ?? undefined,
  runtime: t.runtime ?? undefined, cast: t.top_cast ?? undefined,
});

export function Demo({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const [data, setData] = useState<Data>(load);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* full or blocked: keep working in memory */ }
    void cache.invalidateQueries({ queryKey: ['viewings'] });
  }, [data, cache]);

  const value = useMemo(() => {
    const members = data.members.map((m): Member => ({ ...m, owner: m.id === OWNER }));
    const me = members.find((m) => m.id === data.meId) ?? members[0];
    const logs = data.logs.filter((l) => l.memberId === me.id).sort(newest);
    // Match the film_ratings view, including ratings from before logging was required.
    const current = new Map<string, FilmRating>();
    for (const { memberId, filmId, score } of [...data.logs].sort(newest)) {
      const key = `${memberId}:${filmId}`;
      if (score && !current.has(key)) current.set(key, { memberId, filmId, score });
    }
    const ratings = [...current.values(), ...(data.legacyRatings ?? [])];

    const actions: Actions = {
      addTmdbFilm: async (tmdbId) => {
        const known = data.films.find((f) => f.tmdbId === tmdbId);
        if (known) return known.id;
        const t = await filmService<any>({ tmdbId });
        const f: Film = { id: `film-${uid()}`, title: t.title, year: t.year, tmdbId, director: t.director ?? undefined, poster: t.poster ?? undefined, tmdbAt: Date.now(), ...facts(t) };
        setData((d) => ({ ...d, films: [...d.films, f] }));
        return f.id;
      },
      addDetails: async (filmId) => {
        const f = data.films.find((x) => x.id === filmId)!;
        const t = await filmService<any>(f.tmdbId ? { tmdbId: f.tmdbId } : { title: f.title, year: f.year });
        setData((d) => ({ ...d, films: d.films.map((x) => (x.id === filmId ? { ...x, tmdbId: t.tmdb_id, director: x.director ?? t.director ?? undefined, poster: t.poster ?? undefined, tmdbAt: Date.now(), ...facts(t) } : x)) }));
      },
      saveLog: async (input, rating) => {
        const id = input.id ?? uid();
        setData((d) => {
          const previous = d.logs.find(l => l.id === input.id);
          const log: Log = {
            ...input, id, memberId: me.id, note: input.note.trim(),
            createdAt: previous ? previous.createdAt : new Date().toISOString(),
            score: rating === undefined ? previous?.score : rating ?? undefined,
          };
          return {
            ...d,
            logs: [...d.logs.filter((l) => l.id !== log.id), log],
            legacyRatings: d.legacyRatings?.filter(r => !log.score || r.memberId !== me.id || r.filmId !== log.filmId),
          };
        });
        return id;
      },
      addThread: async (title, subject, body, titleSpoiler, category) => {
        const id = uid();
        setData((d) => ({ ...d, threads: [...d.threads, { id, title: title.trim(), titleSpoiler, ...subject, category, posts: [{ id: uid(), authorId: me.id, at: Date.now(), body: body.trim() }] }] }));
        return id;
      },
      moveThread: async (id, category) => setData(d => ({ ...d, threads: d.threads.map(t => t.id === id ? { ...t, category } : t) })),
      addPost: async (threadId, body, replyTo) => {
        const id = uid();
        setData((d) => ({ ...d, threads: d.threads.map((t) => (t.id === threadId ? { ...t, posts: [...t.posts, { id, authorId: me.id, at: Date.now(), body: body.trim(), replyTo }] } : t)) }));
        return id;
      },
      importLogs: async (entries, kind) => {
        let next = data;
        let added = 0;
        for (const e of entries) {
          const existing = next.films.find(f => f.tmdbId === e.tmdb_id);
          const f = existing ?? { id: uid(), title: e.title, year: e.year, tmdbId: e.tmdb_id };
          if (!existing) next = { ...next, films: [...next.films, f] };
          if (next.logs.some((l) => l.memberId === me.id && l.filmId === f.id && (kind === 'watched' || l.date === e.date))) continue;
          next = { ...next, logs: [...next.logs, { id: uid(), memberId: me.id, filmId: f.id, date: e.date, createdAt: new Date().toISOString(), letterboxdUri: e.letterboxd_uri ?? undefined, note: e.note, tags: e.tags }] };
          added++;
        }
        setData(next);
        return added;
      },
      saveProfile: async (bio, favorites) => setData((d) => ({ ...d, members: d.members.map((m) => (m.id === me.id ? { ...m, bio: bio.trim(), favorites } : m)) })),
      viewings: async (where) => data.logs
        .filter((l) => ('film_id' in where ? l.filmId === where.film_id : l.memberId === where.member_id))
        .map((l) => ({ ...l, note: '', tags: [] })),
      demo: {
        viewAs: (meId) => setData((d) => ({ ...d, meId })),
        reset: () => { setData(makeSeed()); return () => setData(data); },
      },
    };
    return { ...views({ ...data, members, logs, ratings }, me), ...actions };
  }, [data]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
