/** Talks to TMDB. The film service uses it, and so does the demo on this computer. */
// deno-lint-ignore-file no-explicit-any
import type { CatalogOptions, CatalogPage, CatalogRequest } from './catalog.ts';
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const yearOf = (r: any) => Number((r.release_date ?? '').slice(0, 4));

/** "FR" gives "France" and "fr" gives "French". A code that has no name stays as it is. */
function inWords(code: string, type: 'region' | 'language') {
  try {
    return (new Intl.DisplayNames(['en'], { type }).of(type === 'region' ? code.toUpperCase() : code) ?? code).slice(0, 100);
  } catch {
    return code;
  }
}

/** The film's original language in words. TMDB's own name comes first: it uses codes of its own, such as "cn" for Cantonese. */
function languageOf(d: any): string | null {
  const code = d.original_language;
  if (!code || code === 'xx') return null;
  const named = (d.spoken_languages ?? []).find((l: any) => l.iso_639_1 === code)?.english_name;
  return named ? String(named).slice(0, 100) : inWords(code, 'language');
}

export function tmdbWith(token: string) {
  async function ask(path: string): Promise<any> {
    const res = await fetch(`https://api.themoviedb.org/3${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`TMDB answered ${res.status}`);
    return res.json();
  }

  // Keep the small TMDB filter dictionaries in this worker, never a full film dump.
  async function dictionaries() {
    const [genres, countries, languages] = await Promise.all([
      ask('/genre/movie/list'), ask('/configuration/countries'), ask('/configuration/languages'),
    ]);
    return {
      genres: new Map<string, string>(genres.genres.map((g: any) => [g.name, String(g.id)])),
      countries: new Map<string, string>(countries.map((c: any) => [inWords(c.iso_3166_1, 'region'), c.iso_3166_1])),
      languages: new Map<string, string>(languages.filter((l: any) => l.iso_639_1 && l.iso_639_1 !== 'xx')
        .map((l: any) => [inWords(l.iso_639_1, 'language'), l.iso_639_1])),
    };
  }
  let cached: ReturnType<typeof dictionaries> | undefined;
  function codes() {
    return cached ??= dictionaries().catch(error => { cached = undefined; throw error; });
  }
  async function catalogOptions(): Promise<CatalogOptions> {
    const d = await codes();
    return { genres: [...d.genres.keys()], countries: [...d.countries.keys()], languages: [...d.languages.keys()] };
  }

  async function catalog(c: CatalogRequest): Promise<CatalogPage> {
    const q = c.query.trim();
    const params = new URLSearchParams({ include_adult: 'false', page: String(c.page) });
    const empty = { films: [], more: false };
    const d = c.genres?.length || c.country || c.language ? await codes() : undefined;
    const genres = (c.genres ?? []).map(g => d?.genres.get(g));
    const language = c.language && d?.languages.get(c.language);
    const country = c.country && d?.countries.get(c.country);
    if (genres.includes(undefined) || (c.language && !language) || (c.country && !country)) return empty;
    const lengths = { short: [1, 89], medium: [90, 120], long: [121, 1500] };
    const range = c.length && lengths[c.length];
    let result;
    if (q) {
      const [, title, year] = q.match(/^(.+?)\s+\(?((?:18|19|20)\d\d)\)?$/) ?? [];
      params.set('query', title ?? q);
      if (year) params.set('year', year);
      result = await ask(`/search/movie?${params}`);
      if (year && !result.total_results) {
        params.delete('year');
        params.set('query', q);
        result = await ask(`/search/movie?${params}`);
      }
    } else {
      params.set('sort_by', c.sort === 'title' ? 'title.asc' : c.sort === 'newest' ? 'primary_release_date.desc' : 'popularity.desc');
      if (c.sort === 'newest') params.set('primary_release_date.lte', new Date().toISOString().slice(0, 10));
      if (c.decade) {
        params.set('primary_release_date.gte', `${c.decade}-01-01`);
        const end = `${c.decade + 9}-12-31`;
        if ((params.get('primary_release_date.lte') ?? end) >= end) params.set('primary_release_date.lte', end);
      }
      if (genres.length) params.set('with_genres', genres.join(','));
      if (language) params.set('with_original_language', language);
      if (country) params.set('with_origin_country', country);
      if (range) {
        params.set('with_runtime.gte', String(range[0]));
        params.set('with_runtime.lte', String(range[1]));
      }
      if (c.person) {
        const people = await ask(`/search/person?${new URLSearchParams({ query: c.person, include_adult: 'false' })}`);
        const person = people.results.find((p: any) => !p.adult && fold(p.name) === fold(c.person!));
        if (!person) return empty;
        params.set('with_people', String(person.id));
      }
      result = await ask(`/discover/movie?${params}`);
    }
    let rows = result.results.filter((r: any) => !r.adult && !r.softcore && r.title && yearOf(r)
      && (!q || ((!c.decade || Math.floor(yearOf(r) / 10) * 10 === c.decade)
        && genres.every(g => r.genre_ids?.includes(Number(g))) && (!language || r.original_language === language))));
    // Title search lacks Discover's advanced filters. Only inspect matching titles
    // when necessary, in small batches so one search cannot burst 20 requests.
    if (q && (range || c.person || country)) {
      const matches = [];
      for (let i = 0; i < rows.length; i += 4) {
        const batch = await Promise.all(rows.slice(i, i + 4).map(async (r: any) => {
          const movie = await ask(`/movie/${r.id}${c.person ? '?append_to_response=credits' : ''}`);
          if (!movie || (country && !movie.origin_country?.includes(country))) return;
          if (range && !(movie.runtime >= range[0] && movie.runtime <= range[1])) return;
          if (c.person && ![...movie.credits.cast, ...movie.credits.crew].some(p => p.name === c.person)) return;
          return r;
        }));
        matches.push(...batch.filter(Boolean));
      }
      rows = matches;
    }
    return {
      films: rows.map((r: any) => ({ tmdbId: r.id, title: r.title, year: yearOf(r), poster: r.poster_path || undefined })),
      more: c.page < Math.min(500, result.total_pages),
    };
  }

  async function find(query: string, year?: string): Promise<any[]> {
    const params = new URLSearchParams({ query, include_adult: 'false' });
    if (year) params.set('year', year);
    const found = ((await ask(`/search/movie?${params}`))?.results ?? []).filter((r: any) => !r.adult && !r.softcore && yearOf(r));
    // TMDB lists many home videos and unknown shorts. Films that people rated come first, and nothing is left out.
    const known = (r: any) => Number(r.vote_count >= 10);
    return found.sort((a: any, b: any) => known(b) - known(a));
  }

  async function search(text: string) {
    const q = text.trim().slice(0, 200);
    if (!q) return [];
    // "Cure 1997" searches for Cure in 1997. If that finds nothing, the number is part of the title.
    const [, title, year] = q.match(/^(.+?)\s+\(?((?:18|19|20)\d\d)\)?$/) ?? [];
    const found = title ? await find(title, year) : [];
    return (found.length ? found : await find(q)).slice(0, 12).map((r) => ({ tmdbId: r.id as number, title: r.title as string, year: yearOf(r) }));
  }

  // Import matching must consider every exact match, including less popular films.
  async function candidates(title: string, year: number) {
    const params = new URLSearchParams({ query: title, year: String(year), include_adult: 'false' });
    const matches = new Map<number, { tmdb_id: number; title: string; year: number }>();
    for (let page = 1; ; page++) {
      params.set('page', String(page));
      const result = await ask(`/search/movie?${params}`);
      if (!Array.isArray(result?.results)) throw new Error('Incomplete TMDB response');
      for (const r of result.results) {
        if (r.adult || r.softcore || yearOf(r) !== year) continue;
        if (![r.title, r.original_title].some(t => t && fold(t) === fold(title))) continue;
        matches.set(r.id, { tmdb_id: r.id, title: r.title, year });
      }
      if (page >= (result.total_pages ?? 1)) break;
      if (page >= 10) throw new Error('Too many results to identify this film');
    }
    return [...matches.values()];
  }

  /** Only enrich a title-only film automatically if the match is unique. */
  async function match(title: string, year: number): Promise<number | undefined> {
    const hits = await candidates(title, year);
    return hits.length === 1 ? hits[0].tmdb_id : undefined;
  }

  // Page-only details. Keep these out of the database and catalogue payload.
  async function overview(id: number) {
    const d = await ask(`/movie/${id}?append_to_response=credits`);
    if (!d || d.adult || d.softcore) return null;
    // A director may also have written the film. Show one portrait per person.
    const crew = new Map<number, { name: string; profile: string | null; jobs: Set<string> }>();
    for (const c of d.credits?.crew ?? []) {
      if (!['Director', 'Writer', 'Screenplay'].includes(c.job)) continue;
      const person = crew.get(c.id) ?? { name: c.name, profile: c.profile_path || null, jobs: new Set<string>() };
      person.jobs.add(c.job);
      crew.set(c.id, person);
    }
    return {
      backdrop: d.backdrop_path || null,
      synopsis: d.overview ?? '',
      cast: (d.credits?.cast ?? []).slice(0, 6).map((c: any) => ({ name: c.name, role: c.character, profile: c.profile_path || null })),
      crew: [...crew.values()].map(({ name, profile, jobs }) => ({ name, profile, role: [...jobs].join(', ') })),
    };
  }

  async function details(id: number) {
    const d = await ask(`/movie/${id}?append_to_response=credits`);
    if (!d || d.adult || d.softcore || !yearOf(d)) return null;
    const people = (rows: any[], kind: 'cast' | 'crew') => rows
      .filter(c => Number.isInteger(c.id) && c.id > 0 && c.name?.trim())
      .map((c, pos) => ({
        id: c.id, name: c.name.trim(), profile: c.profile_path || null, pos, kind,
        role: (kind === 'crew' ? c.job : c.character) || (kind === 'crew' ? 'Crew' : 'Cast'),
      }));
    const cast = people([...(d.credits?.cast ?? [])].sort((a, b) => a.order - b.order), 'cast');
    const crew = people(d.credits?.crew ?? [], 'crew');
    const genres = (d.genres ?? []).filter((g: any) => Number.isInteger(g.id) && g.name);
    const countries: string[] = d.origin_country?.length ? d.origin_country
      : (d.production_countries ?? []).map((c: any) => c.iso_3166_1);
    const country_codes = countries.filter(code => /^[A-Z]{2}$/.test(code));
    return {
      title: d.title.trim() as string, year: yearOf(d), tmdb_id: d.id as number,
      credits: [...crew, ...cast], genre_ids: genres.map((g: any) => g.id), genre_labels: genres,
      country_codes, language_code: /^[a-z]{2}$/.test(d.original_language) ? d.original_language : null,
      poster: (d.poster_path || null) as string | null,
      // The in-memory demo also consumes details, without the SQL catalog view.
      director: crew.filter(c => c.role === 'Director').map(c => c.name).join(', ') || null,
      genres: genres.map((g: any) => g.name),
      country: country_codes.length ? inWords(country_codes[0], 'region') : null,
      language: languageOf(d),
      runtime: d.runtime > 0 && d.runtime <= 1500 ? (d.runtime as number) : null,
      top_cast: [...new Set(cast.map(c => c.name))].slice(0, 10),
    };
  }

  return { search, candidates, match, details, overview, catalog, catalogOptions };
}
