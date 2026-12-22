import { useLocation, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useAllDetails, useTitle } from '../components';
import FilmListing, { type ListingView, type ListedFilm } from '../patterns/films/FilmListing';
import { useStore } from '../store';
import { posterUrl } from '../tmdb';

/**
 * Local films and community activity to merge with live TMDB results. The listing is the Tangible UI
 * "Film listing" pattern. Genres, country, language, runtime and cast come
 * from TMDB; films added before we kept them get them while this page is open.
 */
export function Films() {
  useTitle('Films');
  const [params] = useSearchParams();
  const person = params.get('person') ?? undefined;
  const { data, me } = useStore();
  // Keep Back navigation local to this visit. The query cache expires inactive
  // entries and is cleared on sign-out, unlike search terms saved in the URL.
  const cache = useQueryClient();
  const { key } = useLocation();
  const viewKey = ['filmListing', me.id, key, person];
  useAllDetails(useMemo(() => data.films.map((f) => f.id), [data.films]));

  const films = useMemo(() => {
    const talk = new Map<string, number>();
    for (const t of data.threads) for (const id of t.filmIds) talk.set(id, (talk.get(id) ?? 0) + 1);
    const scores = new Map<string, { average: number; ratings: number }>();
    for (const { filmId, score } of data.ratings) {
      const { average, ratings } = scores.get(filmId) ?? { average: 0, ratings: 0 };
      scores.set(filmId, { average: (average * ratings + score) / (ratings + 1), ratings: ratings + 1 });
    }
    return data.films
      .map((f): ListedFilm => ({
        id: f.id,
        tmdbId: f.tmdbId,
        title: f.title,
        score: scores.get(f.id),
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
  }, [data.films, data.threads, data.ratings]);

  // data.logs holds only my own viewings
  const seen = useMemo(() => new Set(data.logs.map((l) => l.filmId)), [data.logs]);
  const hasSeen = useCallback((f: ListedFilm) => seen.has(f.id), [seen]);

  return (
    <FilmListing key={key} defaultPerson={person} films={films} hasSeen={hasSeen}
      initialView={cache.getQueryData<ListingView>(viewKey)}
      onOpen={view => cache.setQueryData(viewKey, view)} />
  );
}
