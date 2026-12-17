import { useMemo } from 'react';
import { posterUrl, useCatalog, useCatalogOptions } from '../../tmdb';
import type { ListedFilm } from './film';
import { filterFilms, filterOptions, sortFilms, type FilmFilterValues, type FilmSort } from './filtering';

const union = (a: string[], b: string[] = []) => [...new Set([...a, ...b])].sort((x, y) => x.localeCompare(y));

export function useFilmCatalog(
  films: ListedFilm[], query: string, values: FilmFilterValues, sort: FilmSort,
  hasSeen?: (film: ListedFilm) => boolean,
) {
  const { data: choices } = useCatalogOptions();
  const options = useMemo(() => {
    const local = filterOptions(films);
    const decade = Math.floor(new Date().getFullYear() / 10) * 10;
    const decades = Array.from({ length: (decade - 1880) / 10 + 1 }, (_, i) => decade - 10 * i);
    return {
      ...local, timed: true,
      decades: [...new Set([...local.decades, ...decades])].sort((a, b) => b - a),
      genres: union(local.genres, choices?.genres),
      countries: union(local.countries, choices?.countries),
      languages: union(local.languages, choices?.languages),
    };
  }, [films, choices]);

  const { genres, decade, country, language, length, person, score, unseen } = values;
  const remote = useCatalog({
    query, genres: genres.length ? genres : undefined, decade, country, language, length, person,
    sort: !query.trim() && (sort === 'newest' || sort === 'title') ? sort : undefined,
  }, score === undefined);
  const index = useMemo(() => {
    const byId = new Map<number, ListedFilm>();
    const typed = new Map<string, ListedFilm>();
    for (const film of films) {
      if (film.tmdbId) byId.set(film.tmdbId, film);
      else typed.set(`${film.year}:${film.title.toLowerCase()}`, film);
    }
    return { byId, typed };
  }, [films]);

  const local = filterFilms(films, query, values, hasSeen);
  const matches: ListedFilm[] = [];
  for (const t of remote.films) {
    const known = index.byId.get(t.tmdbId) ?? index.typed.get(`${t.year}:${t.title.toLowerCase()}`);
    if (known && unseen && hasSeen?.(known)) continue;
    matches.push(known ?? {
      id: `tmdb:${t.tmdbId}`, tmdbId: t.tmdbId, title: t.title, year: t.year, people: [],
      href: `#/tmdb/${t.tmdbId}`, poster: t.poster ? posterUrl(t.poster, 342) : undefined,
    });
  }
  // Keep TMDB relevance for search and discovery. Community sorts start with our own films.
  const ordered: ListedFilm[] = [];
  if (sort === 'popular' && !query.trim()) {
    // Keep already-visible local picks in place when a new TMDB page arrives.
    for (let i = 0; i < matches.length; i += 20) {
      ordered.push(...matches.slice(i, i + 20), ...local.slice(i / 5, i / 5 + 4));
    }
    ordered.push(...local.slice(Math.ceil(matches.length / 20) * 4));
  } else if (sort === 'discussed' || sort === 'score') {
    ordered.push(...local, ...matches);
  } else {
    ordered.push(...matches, ...local);
  }
  const unique = new Map(ordered.map(f => [f.id, f]));
  return { options, found: sortFilms([...unique.values()], sort), remote };
}
