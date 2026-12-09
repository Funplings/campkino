/** Talks to TMDB. The film service uses it, and so does the demo on this computer. */
// deno-lint-ignore-file no-explicit-any
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const yearOf = (r: any) => Number((r.release_date ?? '').slice(0, 4));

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

  async function details(id: number) {
    const d = await ask(`/movie/${id}?append_to_response=credits`);
    if (!d || d.adult || d.softcore || !yearOf(d)) return null;
    const directors = (d.credits?.crew ?? []).filter((c: any) => c.job === 'Director').map((c: any) => c.name);
    return {
      title: d.title.trim() as string, year: yearOf(d), tmdb_id: d.id as number, tmdb_at: new Date().toISOString(),
      director: (directors.join(', ') || null) as string | null, poster: (d.poster_path || null) as string | null,
    };
  }

  return { search, match, details };
}
