import { useCallback, useMemo } from 'react';
import { useAllDetails, useTitle } from '../components';
import FilmListing, { type ListedFilm } from '../patterns/films/FilmListing';
import { useStore } from '../store';
import { posterUrl } from '../tmdb';

/**
 * Every film on the site, to look through. The listing is the Tangible UI
 * "Film listing" pattern. Genres, country, language, runtime and cast come
 * from TMDB; films added before we kept them get them while this page is open.
 * The site has no ratings, so the score filter and sort stay hidden.
 */
export function Films() {
  useTitle('Films');
  const { data } = useStore();
  useAllDetails(useMemo(() => data.films.map((f) => f.id), [data.films]));

  const films = useMemo(() => {
    // "Most discussed": discussions about the film, then members who want to talk about it
    const talk = new Map<string, number>();
    const bump = (id: string, by: number) => talk.set(id, (talk.get(id) ?? 0) + by);
    for (const t of data.threads) for (const id of t.filmIds) bump(id, 1000);
    for (const f of data.flags) bump(f.filmId, 1);
    return data.films
      .map((f): ListedFilm => ({
        id: f.id,
        title: f.title,
        year: f.year,
        href: `#/film/${f.id}`,
        poster: f.poster ? posterUrl(f.poster, 342) : undefined,
        genres: f.genres,
        country: f.country,
        language: f.language,
        runtime: f.runtime,
        people: [...new Set([...(f.director ? f.director.split(', ') : []), ...(f.cast ?? [])])],
      }))
      .sort((a, b) => (talk.get(b.id) ?? 0) - (talk.get(a.id) ?? 0) || b.year - a.year);
  }, [data.films, data.threads, data.flags]);

  // data.logs holds only my own viewings
  const seen = useMemo(() => new Set(data.logs.map((l) => l.filmId)), [data.logs]);
  const markOf = useCallback((f: ListedFilm) => (seen.has(f.id) ? ('seen' as const) : undefined), [seen]);

  return <FilmListing films={films} markOf={markOf} />;
}
