import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { makeSeed } from './sample-data';
import { FLAG_DAYS, newest, StoreContext, views, type Actions } from './store';
import { filmService } from './tmdb';
import type { Film, Flag, Log, Member, Thread } from './types';

/** The whole site with sample data, in this browser only. No sign-in and no server. */
type Data = { films: Film[]; members: Omit<Member, 'owner'>[]; logs: Log[]; flags: Flag[]; threads: Thread[]; meId: string };

const KEY = 'film-forum-v1';
const OWNER = 'you';
const uid = () => Math.random().toString(36).slice(2, 10);

function load(): Data {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      const data = JSON.parse(saved) as Data;
      // Saved before there were tags.
      const sample = new Map(makeSeed().logs.map((l) => [l.id, l.tags]));
      return {
        ...data,
        logs: data.logs.map((l) => ({ ...l, tags: l.tags ?? sample.get(l.id) ?? [] })),
        // Saved when a discussion could have more than one film. Now each one belongs to its first film.
        threads: data.threads.map((t) => ({ ...t, filmIds: t.filmIds.slice(0, 1) })),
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

function withFilm(d: Data, title: string, year: number): [Data, Film] {
  const key = title.trim().toLowerCase();
  const hit = d.films.find((f) => f.title.toLowerCase() === key && f.year === year);
  if (hit) return [d, hit];
  const film: Film = { id: `film-${uid()}`, title: title.trim(), year };
  return [{ ...d, films: [...d.films, film] }, film];
}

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
    const mine = (f: Flag, filmId: string) => f.memberId === me.id && f.filmId === filmId;

    const actions: Actions = {
      addFilm: async (title, year) => {
        const [next, f] = withFilm(data, title, year);
        setData(next);
        return f.id;
      },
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
      saveLog: async (input, wantsToTalk) => setData((d) => {
        const log: Log = { id: input.id ?? uid(), memberId: me.id, filmId: input.filmId, date: input.date, note: input.note.trim(), tags: input.tags };
        const flags = d.flags.filter((f) => !mine(f, input.filmId));
        return {
          ...d,
          logs: [...d.logs.filter((l) => l.id !== log.id), log],
          flags: wantsToTalk ? [...flags, { memberId: me.id, filmId: input.filmId, at: Date.now() }] : flags,
        };
      }),
      toggleFlag: async (filmId) => setData((d) => {
        const on = d.flags.some((f) => mine(f, filmId) && Date.now() - f.at < FLAG_DAYS * 86_400_000);
        const rest = d.flags.filter((f) => !mine(f, filmId));
        return { ...d, flags: on ? rest : [...rest, { memberId: me.id, filmId, at: Date.now() }] };
      }),
      addThread: async (title, filmId, body) => {
        const id = uid();
        setData((d) => ({ ...d, threads: [...d.threads, { id, title: title.trim(), filmIds: [filmId], posts: [{ id: uid(), authorId: me.id, at: Date.now(), body: body.trim() }] }] }));
        return id;
      },
      addPost: async (threadId, body, replyTo) => {
        const id = uid();
        setData((d) => ({ ...d, threads: d.threads.map((t) => (t.id === threadId ? { ...t, posts: [...t.posts, { id, authorId: me.id, at: Date.now(), body: body.trim(), replyTo }] } : t)) }));
        return id;
      },
      importLogs: async (entries) => {
        let next = data;
        let added = 0;
        for (const e of entries) {
          const [more, f] = withFilm(next, e.title, e.year);
          next = more;
          if (next.logs.some((l) => l.memberId === me.id && l.filmId === f.id && l.date === e.date)) continue;
          next = { ...next, logs: [...next.logs, { id: uid(), memberId: me.id, filmId: f.id, date: e.date, note: e.note, tags: e.tags }] };
          added++;
        }
        setData(next);
        return added;
      },
      saveProfile: async (name, bio) => setData((d) => ({ ...d, members: d.members.map((m) => (m.id === me.id ? { ...m, name: name.trim(), bio: bio.trim() } : m)) })),
      viewings: async (where) => data.logs
        .filter((l) => ('film_id' in where ? l.filmId === where.film_id : l.memberId === where.member_id))
        .map((l) => ({ ...l, note: '', tags: [] })),
      demo: {
        viewAs: (meId) => setData((d) => ({ ...d, meId })),
        reset: () => { setData(makeSeed()); return () => setData(data); },
      },
    };
    return { ...views({ ...data, members, logs }, me), ...actions };
  }, [data]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
