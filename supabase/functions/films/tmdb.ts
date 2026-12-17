/** Talks to TMDB. The film service uses it, and so does the demo on this computer. */
// deno-lint-ignore-file no-explicit-any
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

  /** The TMDB id of the film with exactly this title and year. */
  async function match(title: string, year: number): Promise<number | undefined> {
    return (await find(title, String(year))).find((r) => fold(r.title) === fold(title) && yearOf(r) === year)?.id;
  }

  // Page-only details. Keep these out of the database and catalogue payload.
  async function overview(id: number) {
    const d = await ask(`/movie/${id}?append_to_response=credits`);
    if (!d || d.adult || d.softcore) return null;
    return {
      synopsis: d.overview ?? '',
      cast: (d.credits?.cast ?? []).slice(0, 6).map((c: any) => ({ name: c.name, role: c.character })),
      crew: (d.credits?.crew ?? []).filter((c: any) => ['Director', 'Writer', 'Screenplay'].includes(c.job))
        .map((c: any) => ({ name: c.name, role: c.job })),
    };
  }

  async function details(id: number) {
    const d = await ask(`/movie/${id}?append_to_response=credits`);
    if (!d || d.adult || d.softcore || !yearOf(d)) return null;
    const directors = (d.credits?.crew ?? []).filter((c: any) => c.job === 'Director').map((c: any) => c.name);
    const cast = [...(d.credits?.cast ?? [])].sort((a: any, b: any) => a.order - b.order).map((c: any) => c.name as string);
    const country = d.origin_country?.[0] ?? d.production_countries?.[0]?.iso_3166_1;
    return {
      title: d.title.trim() as string, year: yearOf(d), tmdb_id: d.id as number, tmdb_at: new Date().toISOString(),
      director: (directors.join(', ') || null) as string | null, poster: (d.poster_path || null) as string | null,
      genres: (d.genres ?? []).map((g: any) => g.name as string).slice(0, 20),
      country: country ? inWords(country, 'region') : null,
      language: languageOf(d),
      runtime: d.runtime > 0 && d.runtime <= 1500 ? (d.runtime as number) : null,
      top_cast: [...new Set(cast)].slice(0, 10),
    };
  }

  return { search, match, details, overview };
}
