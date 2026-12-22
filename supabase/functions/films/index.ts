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

/** A film copied from TMDB before genres were kept is not fresh: it has more to copy. */
const fresh = (f: any) => f.tmdb_at && Date.now() - Date.parse(f.tmdb_at) < FRESH && (!f.tmdb_id || f.genres !== null);
/** What we copy from TMDB onto a film we have. Our own title and year stay as they are. */
const copied = ({ title: _t, year: _y, ...d }: any) => d;

async function one(query: PromiseLike<{ data: any; error: any }>) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}
const byTmdb = (id: number) => one(db.from('films').select().eq('tmdb_id', id).maybeSingle());
const change = (id: string, to: object) => one(db.from('films').update(to).eq('id', id).select().single());

/** `member` asked for the film. A new film records them, because this service writes with no member of its own. */
async function openTmdb(id: number, member: string) {
  const ours = await byTmdb(id);
  if (ours && fresh(ours)) return ours;
  const d = await tmdb.details(id);
  if (!d) return ours;
  if (ours) return change(ours.id, d);
  // Someone may have typed this film in by hand.
  const typed = await one(db.from('films').select().is('tmdb_id', null).eq('year', d.year).ilike('title', d.title.replace(/[%_\\]/g, '\\$&')).maybeSingle());
  const { data, error } = typed
    ? await db.from('films').update(d).eq('id', typed.id).select().single()
    : await db.from('films').insert({ ...d, added_by: member }).select().single();
  if (!error) return data;
  if (error.code === '23505') return byTmdb(id); // Two people added it at the same moment.
  throw new Error(error.message);
}

async function openFilm(id: string) {
  const f = await one(db.from('films').select().eq('id', id).maybeSingle());
  if (!f || fresh(f)) return f;
  if (f.tmdb_id) {
    const d = await tmdb.details(f.tmdb_id);
    return d ? change(id, copied(d)) : f;
  }
  const hit = await tmdb.match(f.title, f.year);
  const d = hit && !(await byTmdb(hit)) ? await tmdb.details(hit) : null;
  return change(id, d
    ? copied(d)
    : { tmdb_at: new Date().toISOString() });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return send(405, { error: 'Use POST' });
  try {
    const member = await memberId(req);
    if (!member) return send(403, { error: 'Only members can use this' });
    if (!token) return send(503, { error: 'TMDB_READ_TOKEN is not set' });
    const ask = await req.json().catch(() => ({}));
    if (ask.catalogOptions === true) return send(200, await tmdb.catalogOptions());
    if (validCatalog(ask.catalog)) return send(200, await tmdb.catalog(ask.catalog));
    if (Number.isInteger(ask.overview) && ask.overview > 0 && ask.overview < 2 ** 31) return send(200, await tmdb.overview(ask.overview));
    if (typeof ask.search === 'string') return send(200, await tmdb.search(ask.search));
    if (Number.isInteger(ask.tmdbId) && ask.tmdbId > 0 && ask.tmdbId < 2 ** 31) return send(200, await openTmdb(ask.tmdbId, member));
    if (typeof ask.filmId === 'string' && /^[\da-f-]{36}$/i.test(ask.filmId)) return send(200, await openFilm(ask.filmId));
    return send(400, { error: 'Send catalog, search, tmdbId or filmId' });
  } catch (e) {
    console.error('[films]', e instanceof Error ? e.message : e);
    return send(502, { error: 'The film service is not available' });
  }
});
