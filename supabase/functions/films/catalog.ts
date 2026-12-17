// Shared wire format. The browser sends only public filter values.
export type CatalogRequest = {
  query: string;
  page: number;
  sort?: 'newest' | 'title';
  genres?: string[];
  decade?: number;
  country?: string;
  language?: string;
  length?: 'short' | 'medium' | 'long';
  person?: string;
};

export type CatalogFilm = { tmdbId: number; title: string; year: number; poster?: string };
export type CatalogPage = { films: CatalogFilm[]; more: boolean };
export type CatalogOptions = { genres: string[]; countries: string[]; languages: string[] };

export function validCatalog(c: CatalogRequest) {
  return c && typeof c.query === 'string' && c.query.length <= 200
    && Number.isInteger(c.page) && c.page >= 1 && c.page <= 500
    && (!c.genres || (Array.isArray(c.genres) && c.genres.length <= 20 && c.genres.every(g => typeof g === 'string')))
    && [c.country, c.language, c.person].every(s => s === undefined || (typeof s === 'string' && s.length <= 200))
    && (c.decade === undefined || (Number.isInteger(c.decade) && c.decade >= 1800 && c.decade <= 2090))
    && [undefined, 'newest', 'title'].includes(c.sort)
    && [undefined, 'short', 'medium', 'long'].includes(c.length);
}
