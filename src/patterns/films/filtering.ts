import type { ListedFilm } from './film';

/** One field per question. Left out means "any". */
export interface FilmFilterValues {
  genres: string[];
  /** The decade's first year: 1990 */
  decade?: number;
  /** The lowest average to show: 7 means "7 and up" */
  score?: number;
  country?: string;
  language?: string;
  length?: FilmLength;
  /** A name from the cast or crew */
  person?: string;
  /** Hide what the member has marked seen */
  unseen: boolean;
}

export const NO_FILTERS: FilmFilterValues = { genres: [], unseen: false };

export type FilmLength = 'short' | 'medium' | 'long';

export const LENGTHS: { value: FilmLength; label: string; test: (minutes: number) => boolean }[] = [
  { value: 'short', label: 'Under 90 minutes', test: (minutes) => minutes < 90 },
  { value: 'medium', label: '90 to 120 minutes', test: (minutes) => minutes >= 90 && minutes <= 120 },
  { value: 'long', label: 'Over 120 minutes', test: (minutes) => minutes > 120 },
];

export const SCORES = [9, 8, 7, 6];

export type FilmSort = 'popular' | 'discussed' | 'score' | 'newest' | 'title';

export const SORTS: { value: FilmSort; label: string }[] = [
  { value: 'popular', label: 'Most popular' },
  { value: 'discussed', label: 'Most discussed' },
  { value: 'score', label: 'Highest rated' },
  { value: 'newest', label: 'Newest' },
  { value: 'title', label: 'Title, A to Z' },
];

const decadeOf = (year: number) => Math.floor(year / 10) * 10;
const unique = <T>(values: T[]) => [...new Set(values)];
const byName = (a: string, b: string) => a.localeCompare(b);
const present = <T>(value: T | undefined): value is T => value !== undefined && value !== '';

/** What each filter can offer, read off the films themselves */
export function filterOptions(films: ListedFilm[]) {
  return {
    genres: unique(films.flatMap((film) => film.genres ?? [])).sort(byName),
    decades: unique(films.map((film) => decadeOf(film.year))).sort((a, b) => b - a),
    countries: unique(films.map((film) => film.country).filter(present)).sort(byName),
    languages: unique(films.map((film) => film.language).filter(present)).sort(byName),
    people: unique(films.flatMap((film) => film.people)).sort(byName),
    // Camp Kino change: whether the catalogue has the data for these filters at all
    scored: films.some((film) => film.score),
    timed: films.some((film) => film.runtime !== undefined),
  };
}

/**
 * The films that pass the search and every filter that's set. Genres are
 * "all of": Comedy and Horror shows the horror comedies, so each pick
 * narrows, as every other filter does. Unrated films fail a score filter.
 */
export function filterFilms(
  films: ListedFilm[],
  query: string,
  values: FilmFilterValues,
  hasSeen?: (film: ListedFilm) => boolean,
) {
  // Match the film service's title + year syntax locally, including while
  // the service is unavailable. Also keep literal titles like Blade Runner 2049.
  const q = query.trim().replace(/\s+/g, ' ').toLowerCase();
  const [, title, year] = q.match(/^(.+?)\s+\(?((?:18|19|20)\d\d)\)?$/) ?? [];
  const length = LENGTHS.find((item) => item.value === values.length);
  return films.filter(
    (film) =>
      (!q || film.title.toLowerCase().includes(q) ||
        (film.year === Number(year) && film.title.toLowerCase().includes(title))) &&
      values.genres.every((genre) => film.genres?.includes(genre)) &&
      (values.decade === undefined || decadeOf(film.year) === values.decade) &&
      (values.score === undefined || (film.score !== undefined && film.score.average >= values.score)) &&
      (!values.country || film.country === values.country) &&
      (!values.language || film.language === values.language) &&
      (!length || (film.runtime !== undefined && length.test(film.runtime))) &&
      (!values.person || film.people.includes(values.person)) &&
      (!values.unseen || !hasSeen?.(film)),
  );
}

/** `popular` is the order the films came in */
export function sortFilms(films: ListedFilm[], sort: FilmSort) {
  if (sort === 'popular' || sort === 'discussed') return films;
  const sorted = [...films];
  if (sort === 'score') sorted.sort((a, b) => (b.score?.average ?? 0) - (a.score?.average ?? 0));
  if (sort === 'newest') sorted.sort((a, b) => b.year - a.year);
  if (sort === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
  return sorted;
}

/** Each filter that's set, as words for its chip and a way to take it off */
export function activeFilters(values: FilmFilterValues): { key: string; label: string; without: FilmFilterValues }[] {
  const length = LENGTHS.find((item) => item.value === values.length);
  return [
    ...values.genres.map((genre) => ({
      key: `genre-${genre}`,
      label: genre,
      without: { ...values, genres: values.genres.filter((item) => item !== genre) },
    })),
    values.decade !== undefined && {
      key: 'decade',
      label: `${values.decade}s`,
      without: { ...values, decade: undefined },
    },
    values.score !== undefined && {
      key: 'score',
      label: `Rated ${values.score} and up`,
      without: { ...values, score: undefined },
    },
    values.country && { key: 'country', label: values.country, without: { ...values, country: undefined } },
    values.language && { key: 'language', label: values.language, without: { ...values, language: undefined } },
    length && { key: 'length', label: length.label, without: { ...values, length: undefined } },
    values.person && { key: 'person', label: `With ${values.person}`, without: { ...values, person: undefined } },
    values.unseen && { key: 'unseen', label: 'Not seen by me', without: { ...values, unseen: false } },
  ].filter((item) => !!item);
}

/**
 * When nothing matches: the one thing to let go of that brings the most
 * films back, be it a filter or the search. Nothing, when no single change
 * would bring any.
 */
export function loosen(
  films: ListedFilm[],
  query: string,
  values: FilmFilterValues,
  hasSeen?: (film: ListedFilm) => boolean,
): { label: string; action: string; count: number; query: string; values: FilmFilterValues } | undefined {
  const candidates = [
    ...activeFilters(values).map((item) => ({
      label: `the filter “${item.label}”`,
      action: 'Remove that filter',
      query,
      values: item.without,
    })),
    ...(query.trim() ? [{ label: `the search “${query.trim()}”`, action: 'Clear the search', query: '', values }] : []),
  ].map((item) => ({ ...item, count: filterFilms(films, item.query, item.values, hasSeen).length }));
  const best = candidates.sort((a, b) => b.count - a.count)[0];
  return best && best.count > 0 ? best : undefined;
}
