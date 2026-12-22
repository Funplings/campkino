import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DEMO, must, supabase } from './supabase';
import type { Film } from './types';
import type { CatalogOptions, CatalogPage, CatalogRequest } from '../supabase/functions/films/catalog';

export type TmdbFilm = Pick<Film, 'title' | 'year'> & { tmdbId: number };

type Ask = { importMatches: { title: string; year: number }[] } | { catalog: CatalogRequest } | { catalogOptions: true } | { overview: number } | { tmdbId: number } | { filmId: string } | { title: string; year: number };

/** The film service: supabase/functions/films. In the demo: demo-plugin.ts. */
export async function filmService<T>(body: Ask, signal?: AbortSignal): Promise<NonNullable<T>> {
  if (!DEMO) return must(supabase.functions.invoke<T>('films', { body, signal }));
  const res = await fetch('/api/films', { method: 'POST', body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error(`The film service answered ${res.status}`);
  return res.json();
}

export const profileUrl = (path: string) => `https://image.tmdb.org/t/p/w185${path}`;
export const backdropUrl = (path: string, width: 780 | 1280) => `https://image.tmdb.org/t/p/w${width}${path}`;
export const posterUrl = (path: string, width: 92 | 185 | 342 = 185) => `https://image.tmdb.org/t/p/w${width}${path}`;

const TEN_MINUTES = 10 * 60_000;
export function useCatalogOptions() {
  return useQuery({
    queryKey: ['catalog-options'],
    queryFn: ({ signal }) => filmService<CatalogOptions>({ catalogOptions: true }, signal),
    staleTime: TEN_MINUTES, retry: false,
  });
}

/** Share paginated title results across the catalogue, site search and log form. */
export function useCatalog(request: Omit<CatalogRequest, 'page'>, enabled = true) {
  const q = request.query.trim().replace(/\s+/g, ' ').slice(0, 200);
  const [asked, setAsked] = useState(q);
  useEffect(() => {
    if (!q) { setAsked(''); return; }
    const timer = setTimeout(() => setAsked(q), 250);
    return () => clearTimeout(timer);
  }, [q]);
  const catalog = { ...request, query: q };
  const waiting = !!q && asked !== q;
  const result = useInfiniteQuery({
    queryKey: ['catalog', catalog],
    queryFn: ({ pageParam, signal }) => filmService<CatalogPage>({ catalog: { ...catalog, page: pageParam } }, signal),
    initialPageParam: 1,
    getNextPageParam: (last, _pages, page) => last.more ? page + 1 : undefined,
    enabled: enabled && !waiting, staleTime: TEN_MINUTES, gcTime: TEN_MINUTES, retry: false,
  });
  const pages = enabled ? result.data?.pages : undefined;
  const films = new Map(pages?.flatMap(p => p.films.map(f => [f.tmdbId, f] as const)));
  return {
    films: [...films.values()],
    pending: enabled && !pages && (waiting || result.isPending),
    failed: enabled && result.isError,
    more: enabled && result.hasNextPage,
    fetching: result.isFetchingNextPage,
    next: () => result.fetchNextPage(),
    retry: () => result.isFetchNextPageError ? result.fetchNextPage() : result.refetch(),
  };
}

export function useTmdbSearch(query: string) {
  return useCatalog({ query }, !!query.trim());
}
