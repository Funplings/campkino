import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DEMO, must, supabase } from './supabase';
import type { Film } from './types';

export type TmdbFilm = Pick<Film, 'title' | 'year'> & { tmdbId: number };

type Ask = { overview: number } | { search: string } | { tmdbId: number } | { filmId: string } | { title: string; year: number };

/** The film service: supabase/functions/films. In the demo: demo-plugin.ts. */
export async function filmService<T>(body: Ask, signal?: AbortSignal): Promise<NonNullable<T>> {
  if (!DEMO && !(import.meta.env.MODE === 'development' && 'overview' in body)) return must(supabase.functions.invoke<T>('films', { body, signal }));
  const res = await fetch('/api/films', { method: 'POST', body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error(`The film service answered ${res.status}`);
  return res.json();
}

export const posterUrl = (path: string, width: 92 | 185 | 342 = 185) => `https://image.tmdb.org/t/p/w${width}${path}`;

const TEN_MINUTES = 10 * 60_000;
const searchKey = (q: string) => ['film-search', q.toLowerCase().replace(/\s+/g, ' ')];

/**
 * Searches as the query changes, after a short pause.
 * The browser keeps each answer for 10 minutes, so a repeated search shows at once.
 */
export function useTmdbSearch(query: string) {
  const q = query.trim();
  const cache = useQueryClient();
  const saved = (text: string) => !!text && cache.getQueryData(searchKey(text)) !== undefined;
  const [asked, setAsked] = useState(q);
  useEffect(() => {
    if (saved(q)) { setAsked(q); return; }
    const timer = setTimeout(() => setAsked(q), 250);
    return () => clearTimeout(timer);
  }, [q]);
  const shown = saved(q) ? q : asked;
  const search = useQuery({
    queryKey: searchKey(shown),
    queryFn: ({ signal }) => filmService<TmdbFilm[]>({ search: shown }, signal),
    enabled: !!shown, staleTime: TEN_MINUTES, gcTime: TEN_MINUTES, retry: false,
  });
  const current = !!q && shown === q;
  return {
    films: current ? search.data ?? [] : [],
    pending: !!q && (!current || search.isPending),
    failed: current && search.isError,
  };
}
