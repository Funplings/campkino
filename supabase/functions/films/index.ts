// deno-lint-ignore-file no-explicit-any
/**
 * The film service. It keeps the TMDB token out of the browser, and only members can use it.
 *   { catalog: { query: "", page: 1 } }  browse or search without saving films
 *   { search: "cure 1997" }  films that match
 *   { tmdbId: 36095 }        our copy of this TMDB film. Adds it if it is new.
 *   { filmId: "..." }        our copy of this film, with the director, poster, genres, country, language,
 *                            runtime and top cast when TMDB has them
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { validCatalog } from './catalog.ts';
import { tmdbWith } from './tmdb.ts';

const FRESH = 150 * 86_400_000; // TMDB lets us keep its data for 6 months.
const url = Deno.env.get('SUPABASE_URL')!;
const token = Deno.env.get('TMDB_READ_TOKEN');
const tmdb = tmdbWith(token ?? '');
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
const db = createClient(url, secret, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const send = (status: number, body: unknown) => Response.json(body, { status, headers: cors });

/**
 * The caller's member id, or null. The database checks the token and shows member rows to members
 * only, so a row for the id in the token proves both who is asking and that they are a member.
 */
async function memberId(req: Request): Promise<string | null> {
  const Authorization = req.headers.get('Authorization') ?? '', apikey = req.headers.get('apikey') ?? '';
  let id: unknown;
  try {
    const claims = Authorization.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    id = JSON.parse(atob(claims)).sub;
  } catch { return null; }
  if (typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id)) return null;
  const res = await fetch(`${url}/rest/v1/members?select=id&id=eq.${id}`, { headers: { Authorization, apikey } });
  return res.ok && (await res.json()).length === 1 ? id : null;
}

const fresh = (f: any) => f.genre_ids != null && Date.now() - Date.parse(f.tmdb_at) < FRESH;

async function one(query: PromiseLike<{ data: any; error: any }>) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}
const catalog = () => db.from('film_catalog').select();
const byTmdb = (id: number) => one(catalog().eq('tmdb_id', id).maybeSingle());

// Stamp the attempt separately so a timeout or no result cannot extend a copy's lifetime.
async function fetchFilm(f: any, tmdbId: number | null, member: string) {
  if (f && fresh(f)) return f;
  if (f) {
    f.tmdb_checked_at = new Date().toISOString();
    await one(db.from('films').update({ tmdb_checked_at: f.tmdb_checked_at }).eq('id', f.id));
  }
  const hit = tmdbId ?? await tmdb.match(f.title, f.year);
  if (!hit || (!tmdbId && await byTmdb(hit))) return f;
  const movie = await tmdb.details(hit);
  if (!movie) return f;
  const id = await one(db.rpc('store_tmdb_film', { movie, contributor: member, existing: f?.id ?? null }));
  return one(catalog().eq('id', id).single());
}

async function openTmdb(id: number, member: string) {
  return fetchFilm(await byTmdb(id), id, member);
}

async function openFilm(id: string, member: string) {
  const film = await one(catalog().eq('id', id).maybeSingle());
  return film ? fetchFilm(film, film.tmdb_id, member) : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return send(405, { error: 'Use POST' });
  try {
    const member = await memberId(req);
    if (!member) return send(403, { error: 'Only members can use this' });
    if (!token) return send(503, { error: 'TMDB_READ_TOKEN is not set' });
    const ask = await req.json().catch(() => ({}));
    if (Array.isArray(ask.importMatches)) {
      const queries: { title: string; year: number }[] = ask.importMatches;
      if (!queries.length || queries.length > 12 || queries.some(q => !q || typeof q.title !== 'string'
        || !q.title.trim() || q.title.length > 300 || !Number.isInteger(q.year) || q.year < 1870 || q.year > 2100))
        return send(400, { error: 'Invalid import search' });
      const results = [];
      for (let i = 0; i < queries.length; i += 3) {
        results.push(...await Promise.all(queries.slice(i, i + 3).map(q => tmdb.candidates(q.title, q.year))));
      }
      const unique = new Map(results.flat().map(f => [f.tmdb_id, f]));
      if (unique.size) await one(db.from('import_candidates').upsert([...unique.values()]));
      return send(200, results);
    }
    if (ask.catalogOptions === true) return send(200, await tmdb.catalogOptions());
    if (validCatalog(ask.catalog)) return send(200, await tmdb.catalog(ask.catalog));
    if (Number.isInteger(ask.overview) && ask.overview > 0 && ask.overview < 2 ** 31) return send(200, await tmdb.overview(ask.overview));
    if (typeof ask.search === 'string') return send(200, await tmdb.search(ask.search));
    if (Number.isInteger(ask.tmdbId) && ask.tmdbId > 0 && ask.tmdbId < 2 ** 31) return send(200, await openTmdb(ask.tmdbId, member));
    if (typeof ask.filmId === 'string' && /^[\da-f-]{36}$/i.test(ask.filmId)) return send(200, await openFilm(ask.filmId, member));
    return send(400, { error: 'Send catalog, search, tmdbId or filmId' });
  } catch (e) {
    console.error('[films]', e instanceof Error ? e.message : e);
    return send(502, { error: 'The film service is not available' });
  }
});
