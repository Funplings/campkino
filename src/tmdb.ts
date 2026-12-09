import { useEffect, useState } from 'react';
import { DEMO, must, supabase } from './supabase';
import type { Film } from './types';

export type TmdbFilm = Pick<Film, 'title' | 'year'> & { tmdbId: number };

type Ask = { search: string } | { tmdbId: number } | { filmId: string } | { title: string; year: number };

/** The film service: supabase/functions/films. In the demo: demo-plugin.ts. */
export async function filmService<T>(body: Ask, signal?: AbortSignal): Promise<NonNullable<T>> {
  if (!DEMO) return must(supabase.functions.invoke<T>('films', { body, signal }));
  const res = await fetch('/api/films', { method: 'POST', body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error(`The film service answered ${res.status}`);
  return res.json();
}

export const posterUrl = (path: string, width: 92 | 185 | 342 = 185) => `https://image.tmdb.org/t/p/w${width}${path}`;

/** Searches as the query changes, after a short pause. */
export function useTmdbSearch(query: string) {
  const q = query.trim();
  const [found, setFound] = useState<{ q: string; films: TmdbFilm[]; failed: boolean }>({ q: '', films: [], failed: false });
  useEffect(() => {
    if (!q) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      filmService<TmdbFilm[]>({ search: q }, abort.signal)
        .then((films) => { if (!abort.signal.aborted) setFound({ q, films, failed: false }); })
        .catch(() => { if (!abort.signal.aborted) setFound({ q, films: [], failed: true }); });
    }, 250);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [q]);
  const current = found.q === q;
  return { films: q && current ? found.films : [], pending: !!q && !current, failed: !!q && current && found.failed };
}
