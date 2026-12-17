/** Writes supabase/seed.sql: sample people and threads for the test copy on this computer. Never load it into the real site. */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { isoDay, makeSeed } from '../src/sample-data.ts';

const now = Date.now();
const d = makeSeed();
const id = (kind: string, key: string) => createHash('md5').update(`${kind}:${key}`).digest('hex').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "'$1-$2-$3-$4-$5'");
const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
const at = (t: number) => `now() - interval '${Math.round((now - t) / 1000)} seconds'`;
const day = (iso: string) => `current_date - ${(Date.parse(isoDay(now)) - Date.parse(iso)) / 86_400_000}`;
const email = (m: string) => q(`${m === 'you' ? 'guest' : m}@example.test`);
const rows = (into: string, values: string[]) => `insert into ${into} values\n  ${values.map((v) => `(${v})`).join(',\n  ')};\n`;

writeFileSync(new URL('../supabase/seed.sql', import.meta.url), [
  '-- Made by scripts/make-seed.ts. Sample data for the test copy on this computer only.',
  rows('public.invites (email, owner)', d.members.map((m) => `${email(m.id)}, ${m.id === 'you'}`)),
  rows('auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)',
    d.members.map((m) => `'00000000-0000-0000-0000-000000000000', ${id('m', m.id)}, 'authenticated', 'authenticated', ${email(m.id)}, now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''`)),
  rows('public.members (id, name, bio, owner)', d.members.map((m) => `${id('m', m.id)}, ${q(m.name)}, ${q(m.bio)}, ${m.id === 'you'}`)),
  rows('public.films (id, title, year, director, tmdb_id)', d.films.map((f) => `${id('f', f.id)}, ${q(f.title)}, ${f.year}, ${q(f.director)}, ${f.tmdbId}`)),
  rows('public.threads (id, title, author_id, created_at)', d.threads.map((t) => `${id('t', t.id)}, ${q(t.title)}, ${id('m', t.posts[0].authorId)}, ${at(t.posts[0].at)}`)),
  rows('public.thread_films (thread_id, film_id, position)', d.threads.flatMap((t) => t.filmIds.map((f, i) => `${id('t', t.id)}, ${id('f', f)}, ${i + 1}`))),
  rows('public.posts (id, thread_id, author_id, body, reply_to, created_at)', d.threads.flatMap((t) => t.posts.map((p) =>
    `${id('p', p.id)}, ${id('t', t.id)}, ${id('m', p.authorId)}, ${q(p.body)}, ${p.replyTo ? id('p', p.replyTo) : 'null'}, ${at(p.at)}`))),
  rows('public.viewings (id, member_id, film_id, seen_on, score)', d.logs.map((l) => `${id('v', l.id)}, ${id('m', l.memberId)}, ${id('f', l.filmId)}, ${day(l.date)}, ${l.score ?? 'null'}`)),
  rows('public.watchlist (member_id, film_id, saved_at)', d.watchlist.map((f, i) => `${id('m', d.meId)}, ${id('f', f)}, now() - interval '${i + 1} days'`)),
  rows('public.private_notes (viewing_id, member_id, body, tags)', d.logs.filter((l) => l.note || l.tags.length).map((l) => `${id('v', l.id)}, ${id('m', l.memberId)}, ${q(l.note)}, array[${l.tags.map(q).join(', ')}]::text[]`)),
].join('\n'));
