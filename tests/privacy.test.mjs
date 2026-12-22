/**
 * Tests the privacy rules with real accounts, on the test copy on this computer:
 *   supabase start && npm test
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';

const env = Object.fromEntries(
  execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    .split('\n').flatMap((l) => { const m = l.match(/^(\w+)="?(.*?)"?$/); return m ? [[m[1], m[2]]] : []; }));
const URL_ = env.API_URL;
assert.match(URL_ ?? '', /^http:\/\/(127\.0\.0\.1|localhost):/, 'These tests make accounts. They run on this computer only.');
const PUBLIC = env.ANON_KEY, SECRET = env.SERVICE_ROLE_KEY;

const off = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SECRET, off);
const anon = createClient(URL_, PUBLIC, off);
/** Runs SQL as the database owner, for what no account may do. */
const sql = (text) => execFileSync('docker', ['exec', '-i', 'supabase_db_betterboxd', 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'], { input: text, encoding: 'utf8' }).trim();

const run = randomUUID().slice(0, 8);
const address = (who) => `${who}-${run}@example.test`;
const TABLES = ['imports', 'import_details', 'import_candidates', 'members', 'member_favorites', 'films', 'threads', 'people', 'film_credits', 'film_catalog', 'genres', 'posts', 'viewings', 'private_notes', 'film_ratings', 'legacy_film_ratings', 'watchlist', 'thread_follows', 'thread_reads', 'invites', 'invite_links'];

/** Signs in the way that a person does: with the one-time token from the email. */
async function signIn(who) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: address(who) });
  assert.ifError(error);
  const c = createClient(URL_, PUBLIC, off);
  const { data: s, error: e2 } = await c.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'email' });
  assert.ifError(e2);
  c.id = s.user.id;
  return c;
}
const ok = ({ data, error }) => { assert.equal(error, null, error?.message); return data; };
const no = ({ data, error }, why) => assert.ok(error || (Array.isArray(data) && data.length === 0), `${why}: this must fail, but it gave ${JSON.stringify(data)}`);

const testId = n => 1000000000 + (parseInt(run, 16) % 100000000) * 10 + n;
const fixtureFilm = (n, title, year) => sql(`insert into public.films (title, year, tmdb_id)
  values ('${title} ${run}', ${year}, ${testId(n)}) returning id`).split('\n')[0];

let alice, bob, carol, film, note, viewing, thread, post;

before(async () => {
  // Bootstrap with links from the seeded owner, just like a new member.
  const codes = sql(`insert into public.invite_links (made_by)
    select m.id from (select id from public.members where active and owner limit 1) m, generate_series(1,3)
    returning code`).split('\n');
  for (const [i, who] of ['alice', 'bob', 'carol'].entries()) ok(await signUpWithLink(who, codes[i]));
  [alice, bob, carol] = await Promise.all(['alice', 'bob', 'carol'].map(signIn));
  ok(await alice.rpc('join_site', { name: `Alice ${run}`, code: codes[0] }));
  sql(`update public.members set owner = true where id = '${alice.id}';
       delete from public.invite_links where code in ('${codes[0]}','${codes[2]}')`);
  ok(await bob.rpc('join_site', { name: `Bob ${run}`, code: codes[1] }));
  sql(`delete from public.invite_links where code = '${codes[1]}'`);
  // Carol signed in but did not finish joining, so Carol is not a member.

  film = fixtureFilm(0, 'Test film', 1974);
  viewing = randomUUID(); note = `secret ${run}`;
  ok(await alice.rpc('save_viewing', { viewing_id: viewing, film_id: film, seen_on: '2026-01-02', note }));
  thread = randomUUID();
  ok(await alice.rpc('start_thread', { thread_id: thread, title: 'Does it end well?', category: 'casual', film_id: film, body: 'I say no.' }));
  post = ok(await alice.from('posts').select().eq('thread_id', thread).single()).id;
});

after(() => {
  sql(`delete from auth.users where email like '%-${run}@example.test';
       delete from public.import_candidates where tmdb_id between ${testId(0)} and ${testId(9)};
       delete from public.invites where email like '%-${run}@example.test';
       delete from public.threads where author_id is null and title = 'Does it end well?';
       delete from public.films f where title like '%${run}%' and not exists (select 1 from public.viewings v where v.film_id = f.id) and not exists (select 1 from public.threads t where t.film_id = f.id);
       delete from public.people where tmdb_id between ${testId(1)} and ${testId(2)};`);
});

test('Every table has row level security, and strangers have no grants', () => {
  assert.equal(sql(`select string_agg(relname, ',') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`), '');
  assert.equal(sql(`select count(*) from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'PUBLIC')`), '0');
  assert.equal(sql(`select count(*) from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'PUBLIC')`), '0');
  assert.equal(sql(`select count(*) from pg_proc p where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.oid <> 'public.registration_allowed(text)'::regprocedure and has_function_privilege('anon', p.oid, 'execute')`), '0');
});

test('All new application tables record creation time by default', () => {
  const missing = sql(`select t.table_schema || '.' || t.table_name
    from information_schema.tables t
    where t.table_schema in ('public','private') and t.table_type='BASE TABLE'
      and not exists (select from information_schema.columns c
        where (c.table_schema,c.table_name)=(t.table_schema,t.table_name)
          and c.column_name = case t.table_name
            when 'members' then 'joined_at' when 'watchlist' then 'saved_at' else 'created_at' end
          and c.data_type='timestamp with time zone' and c.column_default is not null)`);
  assert.equal(missing, '');
});

test('A stranger reads nothing and writes nothing', async () => {
  for (const t of TABLES) no(await anon.from(t).select(), `stranger reads ${t}`);
  no(await anon.from('posts').insert({ thread_id: thread, body: 'spam' }), 'stranger posts');
  no(await anon.rpc('add_film', { title: 'x', year: 2000 }), 'stranger adds a film');
  no(await anon.rpc('join_site', { name: 'Stranger' }), 'stranger joins');
});

test('A person who signed in but is not a member reads nothing and writes nothing', async () => {
  for (const t of TABLES) no(await carol.from(t).select(), `non-member reads ${t}`);
  no(await carol.from('posts').insert({ thread_id: thread, body: 'spam' }).select(), 'non-member posts');
  no(await carol.rpc('add_film', { title: `y ${run}`, year: 2000 }), 'non-member adds a film');
  no(await carol.rpc('start_thread', { thread_id: randomUUID(), title: 'x', category: 'casual', film_id: film, body: 'x' }), 'non-member starts a thread');
});

test('Nobody gets an account without an invite', async () => {
  const { error } = await anon.auth.signInWithOtp({ email: address('nobody') });
  assert.ok(error);
  const { error: e2 } = await anon.auth.signUp({ email: address('nobody'), password: randomUUID() });
  assert.ok(e2);
  assert.equal(sql(`select count(*) from auth.users where email = '${address('nobody')}'`), '0');
});

test('Only a password set after joining can sign a member in', async () => {
  const password = randomUUID(), email = address('mallory');
  const c = createClient(URL_, PUBLIC, off);
  const [{ code }] = ok(await alice.rpc('make_invite_links'));
  ok(await c.auth.signUp({ email, password, options: { data: { invite: code } } }));
  const friend = await signIn('mallory');
  ok(await friend.rpc('join_site', { name: `Friend ${run}`, code }));
  assert.ok((await c.auth.signInWithPassword({ email, password })).error);
  const chosen = randomUUID();
  ok(await friend.auth.updateUser({ password: chosen }));
  ok(await c.auth.signInWithPassword({ email, password: chosen }));
  no(await c.rpc('confirm_member_password'), 'password session authorizes itself');
  no(await c.from('members').select(), 'untrusted password reads members');
  ok(await friend.rpc('confirm_member_password'));
  no(await c.from('members').select(), 'an earlier session gains access');
  ok(await c.auth.signInWithPassword({ email, password: chosen }));
  assert.equal(ok(await c.from('members').select('id').eq('id', friend.id).single()).id, friend.id);
});

test('Members can read threads, and see who saw a film', async () => {
  assert.equal(ok(await bob.from('posts').select().eq('thread_id', thread)).length, 1);
  assert.equal(ok(await bob.from('viewings').select().eq('id', viewing)).length, 1);
});

test('Watchlists are private, deduplicated and shared across sign-ins', async () => {
  const save = c => c.from('watchlist').upsert([{ film_id: film }], { ignoreDuplicates: true });
  const list = c => c.from('watchlist').select('film_id').eq('film_id', film);
  const remove = c => c.from('watchlist').delete().eq('film_id', film).select();
  no(await save(carol), 'non-member saves');
  no(await bob.from('watchlist').insert({ member_id: alice.id, film_id: film }).select(), 'save as another member');
  ok(await save(alice));
  ok(await save(alice));
  const second = await signIn('alice');
  assert.deepEqual(ok(await list(second)), [{ film_id: film }]);
  assert.deepEqual(ok(await list(bob)), []);
  assert.deepEqual(ok(await remove(bob)), []);
  ok(await save(bob));
  assert.equal(ok(await remove(second)).length, 1);
  assert.deepEqual(ok(await list(alice)), []);
  assert.equal(ok(await remove(bob)).length, 1);
});

test('Viewing history keeps one current vote per member by date seen', async () => {
  const save = (client, id, date, rating) => client.rpc('save_rated_viewing', {
    viewing_id: id, film_id: film, seen_on: date, note: '', tags: [], rating,
  });
  const scores = async () => ok(await bob.from('film_ratings').select('score').eq('film_id', film))
    .map(r => r.score).sort((a, b) => a - b);
  const older = randomUUID(), newer = randomUUID(), repeat = randomUUID(), other = randomUUID();
  assert.ok((await bob.from('film_ratings').insert({ film_id: film, score: 5 })).error);
  assert.ok((await bob.from('legacy_film_ratings').insert({ film_id: film, score: 5 })).error);
  assert.ok((await save(carol, older, '2026-01-01', 4)).error);
  for (const invalid of [0, 11]) assert.ok((await save(bob, older, '2026-01-01', invalid)).error);
  assert.deepEqual(ok(await bob.from('viewings').select().eq('id', older)), []);

  ok(await save(alice, other, '2026-02-01', 10));
  ok(await save(bob, newer, '2026-03-01', 8));
  ok(await save(bob, older, '2026-01-01', 6));
  ok(await save(bob, older, '2026-01-01', 7));
  assert.deepEqual(await scores(), [8, 10]);
  no(await alice.from('viewings').update({ score: 1 }).eq('id', newer).select(), 'edit another score');
  assert.ok((await save(alice, newer, '2026-03-01', 1)).error);
  ok(await save(bob, repeat, '2026-04-01', null));
  assert.deepEqual(await scores(), [8, 10]);
  ok(await save(bob, repeat, '2026-03-01', 9));
  ok(await save(bob, newer, '2026-03-01', 5));
  assert.deepEqual(await scores(), [9, 10], 'same day uses creation order');
  assert.deepEqual(ok(await bob.from('viewings').select('score').in('id', [older, newer, repeat])
    .order('seen_on').order('created_at')).map(v => v.score), [7, 5, 9]);
  ok(await save(bob, repeat, '2026-03-01', null));
  assert.deepEqual(await scores(), [5, 10]);
  ok(await save(bob, newer, '2025-12-01', 5));
  assert.deepEqual(await scores(), [7, 10]);
  ok(await bob.from('viewings').delete().in('id', [older, newer, repeat]));
  ok(await alice.from('viewings').delete().eq('id', other));
  assert.deepEqual(await scores(), []);
});

test('An unmatched legacy vote survives an unrated log until replaced', async () => {
  sql(`insert into public.legacy_film_ratings (member_id, film_id, score) values ('${bob.id}', '${film}', 6)`);
  const id = randomUUID();
  const save = rating => bob.rpc('save_rated_viewing', {
    viewing_id: id, film_id: film, seen_on: '2026-01-03', note: '', tags: [], rating,
  });
  assert.ok(Date.parse(ok(await bob.from('legacy_film_ratings').select('created_at')
    .eq('member_id', bob.id).eq('film_id', film).single()).created_at));
  const scores = async () => ok(await alice.from('film_ratings').select('score').eq('film_id', film));
  ok(await save(null));
  assert.deepEqual(await scores(), [{ score: 6 }]);
  ok(await save(8));
  assert.deepEqual(await scores(), [{ score: 8 }]);
  ok(await save(null));
  assert.deepEqual(await scores(), []);
  ok(await bob.from('viewings').delete().eq('id', id));
});

test('Private notes: only the author reads them', async () => {
  assert.equal(ok(await alice.from('private_notes').select().eq('viewing_id', viewing))[0].body, note);
  assert.deepEqual(ok(await bob.from('private_notes').select()), []);
  // Through the diary entry, which Bob can see.
  const joined = await bob.from('viewings').select('*, private_notes(*)').eq('id', viewing);
  assert.ok(!JSON.stringify(joined.data ?? '').includes(note));
  // Even the owner of the site reads only their own notes.
  const v = randomUUID();
  ok(await bob.rpc('save_viewing', { viewing_id: v, film_id: film, seen_on: '2026-01-03', note: `bob ${run}` }));
  assert.equal(ok(await alice.from('private_notes').select().eq('viewing_id', v)).length, 0);
});

test('Private notes: nobody else changes them, deletes them, or takes them', async () => {
  no(await bob.from('private_notes').update({ body: 'x' }).eq('viewing_id', viewing).select(), 'change');
  no(await bob.from('private_notes').delete().eq('viewing_id', viewing).select(), 'delete');
  no(await bob.from('private_notes').insert({ viewing_id: viewing, body: 'x' }).select(), 'write on another diary entry');
  no(await bob.from('private_notes').upsert({ viewing_id: viewing, body: 'x' }).select(), 'overwrite');
  no(await bob.from('viewings').update({ member_id: bob.id }).eq('id', viewing).select(), 'take the diary entry');
  no(await bob.from('viewings').delete().eq('id', viewing).select(), 'delete the diary entry');
  assert.ok((await bob.rpc('save_viewing', { viewing_id: viewing, film_id: film, seen_on: '2026-01-01', note: 'x' })).error);
  assert.equal(ok(await alice.from('private_notes').select().eq('viewing_id', viewing))[0].body, note);
});

test('Tags: only the author reads and changes them', async () => {
  const v = randomUUID(), tag = `tag ${run}`;
  const save = (c, tags, words = '') => c.rpc('save_viewing', { viewing_id: v, film_id: film, seen_on: '2026-01-04', note: words, tags });
  const mine = async () => ok(await alice.from('private_notes').select('body, tags').eq('viewing_id', v));
  // Tags without a note, then with one, then neither.
  ok(await save(alice, ['  ' + tag.toUpperCase(), "70S ", tag, '  ']));
  const update = tags => alice.from('private_notes').update({ tags }).eq('viewing_id', v).select('tags,updated_at').single();
  assert.deepEqual(await mine(), [{ body: '', tags: [tag, '70s'] }]);
  const first = ok(await update(['  CinÉma\t  Noir! ', 'cinéma noir!', '70s']));
  assert.deepEqual(first.tags, ['cinéma noir!', '70s']);
  assert.equal(ok(await update(['CINÉMA NOIR!', '70s'])).updated_at, first.updated_at);
  ok(await save(alice, [tag, '70s']));
  assert.deepEqual(await mine(), [{ body: '', tags: [tag, '70s'] }]);
  for (const q of [bob.from('private_notes').select(), bob.from('private_notes').select().contains('tags', [tag]), bob.from('viewings').select('*, private_notes(*)').eq('id', v)]) {
    assert.ok(!JSON.stringify((await q).data ?? '').includes(tag));
  }
  no(await bob.from('viewings').select('id, private_notes!inner(tags)').contains('private_notes.tags', [tag]), 'find an entry by its tag');
  no(await bob.from('private_notes').update({ tags: ['x'] }).eq('viewing_id', v).select(), 'change');
  assert.ok((await save(bob, ['x'])).error);
  ok(await save(alice, [tag], 'words'));
  assert.deepEqual(await mine(), [{ body: 'words', tags: [tag] }]);
  ok(await save(alice, []));
  assert.deepEqual(await mine(), []);
  // Bad tags.
  assert.ok((await save(alice, Array.from({ length: 31 }, (_, i) => `t${i}`))).error);
  assert.ok((await save(alice, [null])).error);
  assert.ok((await save(alice, ['x'.repeat(3000)])).error);
});

test('Nobody writes as another person, or changes the date', async () => {
  no(await bob.from('posts').insert({ thread_id: thread, body: 'x', author_id: alice.id }).select(), 'post as Alice');
  no(await bob.from('posts').insert({ thread_id: thread, body: 'x', created_at: '2000-01-01' }).select(), 'old post');
  no(await bob.from('threads').insert({ title: 'x', author_id: alice.id }).select(), 'thread as Alice');
  no(await bob.from('viewings').insert({ film_id: film, seen_on: '2026-01-01', member_id: alice.id }).select(), 'diary as Alice');
});

test('Nobody changes posts, threads or films of others', async () => {
  for (const [t, id, to] of [['posts', post, { body: 'x' }], ['threads', thread, { title: 'x' }], ['films', film, { title: 'x' }]]) {
    no(await bob.from(t).update(to).eq('id', id).select(), `change ${t}`);
    no(await bob.from(t).delete().eq('id', id).select(), `delete ${t}`);
  }
  no(await bob.from('films').insert({ title: 'x', year: 2000, poster: '/x.jpg' }).select(), 'set a poster');
});

test('Public viewing edits and private note edits have independent timestamps', async () => {
  const film = fixtureFilm(1, 'Timestamp test', 2000);
  const id = randomUUID();
  const save = (note, rating) => alice.rpc('save_rated_viewing', {
    viewing_id: id, film_id: film, seen_on: '2025-01-02', note, tags: [], rating,
  });
  const dates = async (table) => ok(await alice.from(table).select('created_at,updated_at')
    .eq(table === 'viewings' ? 'id' : 'viewing_id', id).single());
  assert.ok(Date.parse(ok(await alice.from('films').select('created_at').eq('id', film).single()).created_at));
  ok(await save('First', 4));
  const original = await dates('viewings');
  assert.ok(Date.parse(original.created_at));
  assert.equal(original.created_at, original.updated_at);
  assert.deepEqual(await dates('private_notes'), original);
  ok(await save('Edited', 4));
  const edited = await dates('private_notes');
  assert.equal(edited.created_at, original.created_at);
  assert.ok(edited.updated_at > original.updated_at);
  assert.deepEqual(await dates('viewings'), original);
  ok(await save('Edited', 7));
  assert.deepEqual(await dates('private_notes'), edited);
  const rated = await dates('viewings');
  assert.equal(rated.created_at, original.created_at);
  assert.ok(rated.updated_at > original.updated_at);
  no(await alice.from('viewings').update({ updated_at: '2000-01-01' }).eq('id', id).select(), 'backdate viewing edit');
  ok(await alice.from('viewings').delete().eq('id', id));
});

test('Favorite films are ordered, distinct, and editable only by their owner', async () => {
  const other = fixtureFilm(2, 'Second favorite', 2000);
  const picks = { favorite_1: other, favorite_2: film };
  const profileTime = async () => ok(await bob.from('members').select('updated_at').eq('id', bob.id).single()).updated_at;
  const before = await profileTime();
  ok(await bob.from('members').update(picks).eq('id', bob.id).select().single());
  assert.ok(await profileTime() > before);
  assert.deepEqual(ok(await alice.from('members').select('favorite_1,favorite_2').eq('id', bob.id).single()), picks);
  assert.deepEqual(ok(await alice.from('member_favorites').select('position,film_id').eq('member_id', bob.id).order('position')),
    [{position: 1, film_id: other}, {position: 2, film_id: film}]);
  no(await alice.from('members').update({ favorite_1: null }).eq('id', bob.id).select(), 'edit another member’s favorites');
  no(await bob.from('members').update({ favorite_4: film }).eq('id', bob.id).select(), 'duplicate a favorite');
  no(await bob.from('members').update({ favorite_3: randomUUID() }).eq('id', bob.id).select(), 'favorite an unknown film');
  ok(await bob.from('members').update({ favorite_1: null, favorite_2: null }).eq('id', bob.id));
});

test('Reserved metadata is unset and cannot grant privileges or change posts', async () => {
  const metadata = ok(await alice.from('posts').select('edited_at,deleted_at,body_format').eq('id', post).single());
  assert.deepEqual(metadata, { edited_at: null, deleted_at: null, body_format: null });
  no(await alice.from('posts').update({ deleted_at: new Date().toISOString() }).eq('id', post).select(), 'soft delete');
  assert.equal(sql(`select has_table_privilege('authenticated','private.member_preferences','select')
    or has_table_privilege('authenticated','private.member_roles','insert')`), 'f');
});

test('Profiles: you change only yours, and you cannot make yourself the owner', async () => {
  ok(await bob.from('members').update({ bio: 'Hello' }).eq('id', bob.id).select().single());
  no(await bob.from('members').update({ name: 'Renamed' }).eq('id', bob.id).select(), 'change own username');
  no(await bob.from('members').update({ bio: 'x' }).eq('id', alice.id).select(), 'change Alice');
  no(await bob.from('members').update({ owner: true }).eq('id', bob.id).select(), 'become owner');
  no(await bob.from('members').update({ active: true }).eq('id', bob.id).select(), 'become active');
  no(await bob.from('members').update({ invite_limit: 99 }).eq('id', bob.id).select(), 'raise the invite limit');
  no(await bob.from('members').update({ invited_by: null }).eq('id', bob.id).select(), 'change who invited');
  no(await bob.from('members').insert({ id: carol.id, name: 'x' }).select(), 'make a member');
  no(await bob.from('members').delete().eq('id', alice.id).select(), 'delete Alice');
  assert.ok((await bob.rpc('join_site', { name: 'Bob again' })).error);
});

test('An email allowlist entry no longer permits registration', async () => {
  no(await alice.from('invites').insert({ email: address('pal') }).select(), 'owner adds an address');
  sql(`insert into public.invites(email) values ('${address('pal')}')`);
  assert.ok((await anon.auth.signInWithOtp({ email: address('pal') })).error);
  assert.ok((await carol.rpc('join_site', { name: 'No link' })).error);
  assert.equal(ok(await anon.rpc('registration_allowed')), false);
});

/** Signs up the way that the sign-in form does, with the code from an invite link. */
async function signUpWithLink(who, code) {
  return anon.auth.signInWithOtp({ email: address(who), options: { data: { invite: code } } });
}

test('Invite links: a member makes up to 3, an owner makes more', async () => {
  no(await carol.rpc('make_invite_links', { how_many: 1 }), 'a non-member makes a link');
  assert.equal(ok(await bob.rpc('make_invite_links', { how_many: 3 })).length, 3);
  assert.ok((await bob.rpc('make_invite_links', { how_many: 1 })).error, 'a fourth link');
  assert.equal(ok(await alice.rpc('make_invite_links', { how_many: 10 })).length, 10);
  assert.ok((await alice.rpc('make_invite_links', { how_many: 50 })).error, 'too many at once');
});

test('Invite links: you see only your own, and you cannot make or change them by hand', async () => {
  const mine = ok(await bob.from('invite_links').select());
  assert.ok(mine.length === 3 && mine.every((l) => l.made_by === bob.id));
  no(await bob.from('invite_links').insert({ made_by: bob.id }).select(), 'make a link by hand');
  no(await bob.from('invite_links').update({ expires_at: '2100-01-01' }).eq('code', mine[0].code).select(), 'make a link last longer');
  no(await bob.from('invite_links').update({ used_at: null }).eq('made_by', alice.id).select(), 'open a used link');
  no(await carol.from('invite_links').select(), 'a non-member reads links');
  // Taking back an unused link gives the place back.
  ok(await bob.from('invite_links').delete().eq('code', mine[0].code).select());
  ok(await bob.rpc('make_invite_links', { how_many: 1 }));
});

test('An invite link lets one person join, and records who invited them', async () => {
  const link = ok(await alice.rpc('make_invite_links', { how_many: 1 }))[0];
  assert.equal(ok(await anon.rpc('registration_allowed', { code: link.code })), true);
  assert.equal((await signUpWithLink('dave', link.code)).error, null);
  const dave = await signIn('dave');
  ok(await dave.rpc('join_site', { name: `Dave ${run}`, code: link.code }));
  assert.equal(ok(await dave.from('members').select('invited_by').eq('id', dave.id).single()).invited_by, alice.id);
  const used = ok(await alice.from('invite_links').select().eq('code', link.code).single());
  assert.ok(used.used_by === dave.id && used.used_at);
  assert.equal(ok(await anon.rpc('registration_allowed', { code: link.code })), false);
  // The same link does not work again.
  assert.ok((await signUpWithLink('erin', link.code)).error, 'a used link makes an account');
  assert.equal(sql(`select count(*) from auth.users where email = '${address('erin')}'`), '0');
});

test('A link that is old, unknown, or from a member who was shut out does not work', async () => {
  assert.ok((await signUpWithLink('frank', 'not-a-code')).error, 'an unknown code');
  const [old, shut] = ok(await alice.rpc('make_invite_links', { how_many: 2 }));
  sql(`update public.invite_links set expires_at = now() - interval '1 minute' where code = '${old.code}'`);
  assert.ok((await signUpWithLink('frank', old.code)).error, 'an old link');
  sql(`update public.members set deactivated_at = now() where id = '${alice.id}'`);
  assert.ok((await signUpWithLink('frank', shut.code)).error, 'a link from a member who was shut out');
  sql(`update public.members set deactivated_at = null where id = '${alice.id}'`);
  assert.equal(sql(`select count(*) from auth.users where email = '${address('frank')}'`), '0');
});

test('New Google accounts cannot bypass link registration', () => {
  assert.throws(() => sql(`insert into auth.users (id, email, raw_app_meta_data)
    values (gen_random_uuid(), '${address('gus')}', '{"provider":"google"}')`), /valid invite link/);
});

test('Public registration permits joining without a link', async () => {
  sql('update private.registration set open = true');
  try {
    assert.equal(ok(await anon.rpc('registration_allowed')), true);
    ok(await anon.auth.signInWithOtp({ email: address('public') }));
    const person = await signIn('public');
    ok(await person.rpc('join_site', { name: `Public ${run}` }));
    assert.equal(ok(await person.from('members').select('invited_by').eq('id', person.id).single()).invited_by, null);
  } finally {
    sql('update private.registration set open = false');
  }
});

test('Only owners see the site numbers', async () => {
  const stats = ok(await alice.rpc('site_stats', { weeks: 4 }));
  assert.equal(stats.weeks.length, 4);
  assert.ok(stats.totals.members >= 2 && stats.totals.posts >= 1 && stats.totals.waiting >= 1);
  assert.ok((await bob.rpc('site_stats', {})).error, 'a member sees the numbers');
  assert.ok((await carol.rpc('site_stats', {})).error, 'a non-member sees the numbers');
  assert.ok((await anon.rpc('site_stats', {})).error, 'a stranger sees the numbers');
});

test('Thread titles default to unmarked and preserve the author’s spoiler choice', async () => {
  const read = async id => ok(await alice.from('threads').select('title_spoiler').eq('id', id).single()).title_spoiler;
  assert.equal(await read(thread), false);
  for (const flag of [true, false]) {
    const id = randomUUID();
    ok(await bob.rpc('start_thread', {
      thread_id: id, title: 'Does it end well?', category: 'casual', film_id: film, body: 'Yes.', title_spoiler: flag,
    }));
    assert.equal(await read(id), flag);
  }
});

test('Following and read state are private to the active account', async () => {
  const id = randomUUID();
  ok(await bob.from('posts').insert({ id, thread_id: thread, body: 'A response', reply_to: post }));
  const read = c => c.from('thread_reads').select().eq('thread_id', thread);
  assert.ok((await carol.rpc('mark_thread_reads', { post_ids: [id] })).error);
  ok(await alice.rpc('mark_thread_reads', { post_ids: [id] }));
  ok(await alice.rpc('mark_thread_reads', { post_ids: [post] }));
  const replies = ok(await bob.from('posts').select().eq('id', id).single());
  assert.equal(ok(await read(await signIn('alice')))[0].read_until, replies.created_at);
  no(await read(bob), 'read another member’s progress');
  no(await bob.from('thread_reads').insert({member_id: bob.id, thread_id: thread, read_until: '2099-01-01'}), 'forge progress');
  {
    const [table, column, value] = ['thread_follows', 'thread_id', thread];
    const save = c => c.from(table).upsert([{ [column]: value }], { ignoreDuplicates: true });
    const list = c => c.from(table).select().eq(column, value);
    no(await carol.from(table).insert({ [column]: value }), 'non-member writes ' + table);
    no(await bob.from(table).insert({ member_id: alice.id, [column]: value }), 'writing for another member');
    no(await alice.from(table).insert({ [column]: value, created_at: '2000-01-01' }), 'backdate ' + table);
    ok(await save(alice));
    const first = ok(await list(alice))[0].created_at;
    assert.ok(Date.parse(first));
    ok(await save(alice));
    assert.equal(ok(await list(alice))[0].created_at, first);
    no(await list(bob), 'reading another member’s ' + table);
    no(await bob.from(table).delete().eq(column, value).select(), 'deleting another member’s ' + table);
    assert.equal(ok(await list(alice)).length, 1);
    if (table === 'thread_follows') {
      ok(await alice.from(table).delete().eq(column, value));
      assert.deepEqual(ok(await list(alice)), []);
    }
  }
});

test('A reply answers a post in the same thread', async () => {
  const other = randomUUID();
  ok(await bob.rpc('start_thread', { thread_id: other, title: 'Does it end well?', category: 'casual', film_id: film, body: 'Yes.' }));
  ok(await bob.from('posts').insert({ thread_id: thread, body: 'I agree', reply_to: post }).select());
  no(await bob.from('posts').insert({ thread_id: other, body: 'x', reply_to: post }).select(), 'reply across threads');
  no(await bob.from('posts').insert({ thread_id: other, body: '  ' }).select(), 'empty post');
  assert.ok((await bob.rpc('start_thread', { thread_id: randomUUID(), title: 'x', category: 'casual', body: 'x' })).error);
});

test('A discussion is made whole or not at all', async () => {
  no(await bob.from('threads').insert({ id: randomUUID(), title: 'No film and no post' }).select(), 'thread row on its own');
  const id = randomUUID();
  assert.ok((await bob.rpc('start_thread', { thread_id: id, title: 'x', category: 'casual', film_id: film, body: '  ' })).error, 'empty opening post');
  assert.ok((await bob.rpc('start_thread', { thread_id: id, title: 'x', category: 'casual', film_id: randomUUID(), body: 'x' })).error, 'unknown film');
  assert.equal(sql(`select count(*) from public.threads where id = '${id}'`), '0');
  assert.ok((await carol.rpc('start_thread', { thread_id: id, title: 'x', category: 'casual', film_id: film, body: 'x' })).error, 'non-member starts a thread');
  ok(await bob.rpc('start_thread', { thread_id: id, title: 'Does it end well?', category: 'casual', film_id: film, body: 'x' }));
  assert.equal(sql(`select t.author_id = '${bob.id}' and p.author_id = '${bob.id}' from public.threads t join public.posts p on p.thread_id = t.id where t.id = '${id}'`), 't');
});

test('Credits share person identities and discussions have exactly one subject', async () => {
  const movie = { tmdb_id: testId(3), title: `Credits ${run}`, year: 2000, genre_ids: [18],
    genre_labels: [{id: 18, name: 'Drama'}], country_codes: ['FR'], language_code: 'fr',
    credits: [
      { id: testId(1), kind: 'crew', name: 'One', pos: 0, role: 'Director' },
      { id: testId(2), kind: 'crew', name: 'Two', pos: 1, role: 'Director' },
      { id: testId(1), kind: 'cast', name: 'One', pos: 0, role: 'Lead' },
    ] };
  const args = { movie, contributor: alice.id };
  assert.ok((await alice.rpc('store_tmdb_film', args)).error);
  const id = ok(await admin.rpc('store_tmdb_film', args));
  assert.equal(ok(await admin.rpc('store_tmdb_film', {movie, contributor: bob.id})), id);
  sql(`insert into public.films(title,year,kind,tmdb_id) values ('TV ${run}',2000,'tv',${movie.tmdb_id})`);
  const row = ok(await bob.from('film_catalog').select().eq('tmdb_id', movie.tmdb_id).single());
  assert.equal(row.added_by, alice.id);
  assert.equal(row.tmdb_checked_at, row.tmdb_at);
  assert.ok(Date.parse(row.tmdb_at));
  // A recent attempt cannot extend the life of an old copy. Roll back the
  // scheduled job so this check can't expire anyone else's cached data.
  const expired = sql(`begin;
    update public.films set tmdb_at = now() - interval '7 months', tmdb_checked_at = now() where id = '${id}';
    select private.expire_tmdb();
    select genre_ids is null and tmdb_at < now() - interval '6 months'
      and tmdb_checked_at = now() and not exists(select from public.film_credits where film_id = '${id}')
      from public.films where id = '${id}';
    rollback;`);
  assert.ok(expired.split('\n').includes('t'), expired);
  assert.deepEqual(row.genre_names, ['Drama']);
  assert.deepEqual(row.credits.map(c => c.role), ['Lead', 'Director', 'Director']);
  const person_id = row.credits[0].id;
  assert.equal(person_id, row.credits[1].id);
  const data = { thread_id: randomUUID(), title: 'Does it end well?', person_id, category: 'serious', body: 'Yes.' };
  assert.ok((await bob.rpc('start_thread', { ...data, film_id: film })).error);
  assert.ok((await bob.rpc('start_thread', { ...data, category: 'invalid' })).error);
  ok(await bob.rpc('start_thread', data));
  const move = { target: data.thread_id, destination: 'casual' };
  assert.ok((await bob.rpc('move_thread', move)).error);
  assert.ok((await alice.rpc('move_thread', move)).error);
  for (const member of [alice, bob]) {
    no(await member.from('threads').update({ category: 'casual' }).eq('id', data.thread_id).select(), 'recategorize after posting');
  }
  const result = ok(await bob.from('threads').select('category,person:people(name),opening_post_id,posts!posts_thread_id_fkey(id)').eq('id',data.thread_id).single());
  assert.equal(result.category, 'serious');
  assert.equal(result.person.name, 'One');
  assert.equal(result.opening_post_id, result.posts[0].id);
});

test('One file is one private, reversible batch, matched by verified TMDB ID', async () => {
  const candidates = [4, 5].map(n => ({ title: `Same title ${run}`, year: 1999, tmdb_id: testId(n) }));
  no(await bob.from('import_candidates').insert(candidates), 'forge TMDB candidates');
  no(await bob.from('films').insert({ title: 'Custom', year: 2000 }), 'custom film');
  no(await bob.rpc('add_film', { title: 'Custom', year: 2000 }), 'old title-only function');
  ok(await admin.from('import_candidates').insert(candidates));
  const entries = candidates.map((c, i) => ({
    tmdb_id: c.tmdb_id, date: '2025-05-05', logged_on: '2025-06-01', letterboxd_uri: `https://boxd.it/test${i}`,
    note: 'imported', tags: [' Cinema ', 'rewatch', 'CINEMA'],
  }));
  const args = { entries, file_kind: 'diary', total_rows: 3 };
  no(await carol.rpc('import_viewings', args), 'nonmember imports');
  for (const bad of [{ title: 'Missing ID', year: 2000 }, { tmdb_id: testId(9) }]) {
    no(await bob.rpc('import_viewings', { ...args, entries: [entries[0], bad] }), 'unverified film');
    assert.deepEqual(ok(await bob.from('imports').select()), []);
    assert.deepEqual(ok(await bob.from('films').select().eq('tmdb_id', testId(4))), []);
  }
  assert.equal(ok(await bob.rpc('import_viewings', args)), 2);
  const batch = ok(await bob.from('imports').select().single());
  assert.equal(batch.source, 'letterboxd');
  assert.equal(batch.row_count, 3);
  assert.equal(batch.added_count, 2);
  assert.ok(Date.parse(batch.created_at));
  const logs = ok(await bob.from('viewings').select('film_id,seen_on,import_details(*),private_notes(tags)').eq('import_id', batch.id));
  assert.equal(new Set(logs.map(v => v.film_id)).size, 2);
  for (const log of logs) {
    assert.equal(log.seen_on, '2025-05-05');
    assert.equal([log.import_details].flat()[0].logged_on, '2025-06-01');
    assert.match([log.import_details].flat()[0].letterboxd_uri, /^https:\/\/boxd\.it\/test/);
    assert.deepEqual([log.private_notes].flat()[0].tags, ['cinema', 'rewatch']);
  }
  assert.equal(ok(await bob.rpc('import_viewings', args)), 0);
  no(await alice.from('imports').select(), 'other import history');
  no(await alice.from('import_details').select(), 'other original URLs');
  no(await alice.from('private_notes').select().eq('body', 'imported'), 'other notes');
  no(await alice.rpc('undo_import', { batch: batch.id }), 'undo another import');
  assert.equal(ok(await bob.rpc('undo_import', { batch: batch.id })), 2);
  assert.deepEqual(ok(await bob.from('import_details').select()), []);
  assert.deepEqual(ok(await bob.from('private_notes').select().eq('body', 'imported')), []);
  no(await bob.rpc('undo_import', { batch: batch.id }), 'undo twice');
});

test('Watched imports leave the viewing date unknown and preserve manual logs', async () => {
  const id = randomUUID();
  const manual = fixtureFilm(6, 'Manual', 2002);
  ok(await bob.rpc('save_viewing', { viewing_id: id, film_id: manual, seen_on: '2020-02-01', note: '' }));
  fixtureFilm(7, 'Undated', 2000);
  const entries = [7, 6].map(n => ({ tmdb_id: testId(n), date: '2024-01-01', logged_on: '2024-01-01' }));
  const args = { entries, file_kind: 'watched', total_rows: 2 };
  assert.equal(ok(await bob.rpc('import_viewings', args)), 1);
  assert.equal(ok(await bob.rpc('import_viewings', args)), 0);
  const v = ok(await bob.from('viewings').select('seen_on,import_id,import_details(logged_on)')
    .eq('member_id', bob.id).is('seen_on', null).single());
  assert.equal(v.seen_on, null);
  assert.equal([v.import_details].flat()[0].logged_on, '2024-01-01');
  assert.equal(ok(await bob.rpc('undo_import', { batch: v.import_id })), 1);
  assert.equal(ok(await bob.from('viewings').select('seen_on').eq('id', id).single()).seen_on, '2020-02-01');
});

test('A member that the owner shuts out reads nothing', async () => {
  const access = (caller, enabled) => caller.rpc('set_member_active', { target: bob.id, enabled });
  const status = async () => ok(await alice.from('members')
    .select('active,deactivated_at,deactivated_by').eq('id', bob.id).single());
  no(await bob.rpc('set_member_active', { target: alice.id, enabled: false }), 'non-owner disables owner');
  no(await alice.rpc('set_member_active', { target: alice.id, enabled: false }), 'owner disables self');
  no(await bob.from('members').update({ deactivated_at: new Date().toISOString(), deactivated_by: alice.id })
    .eq('id', bob.id).select(), 'forge deactivation');
  ok(await access(alice, false));
  const disabled = await status();
  assert.equal(disabled.active, false);
  assert.equal(disabled.deactivated_by, alice.id);
  assert.ok(Date.parse(disabled.deactivated_at));
  ok(await access(alice, false));
  assert.deepEqual(await status(), disabled);
  no(await access(bob, true), 'reactivate self');
  for (const t of TABLES) no(await bob.from(t).select(), `former member reads ${t}`);
  no(await bob.from('posts').insert({ thread_id: thread, body: 'x' }).select(), 'former member posts');
  ok(await access(alice, true));
  assert.deepEqual(await status(), { active: true, deactivated_at: null, deactivated_by: null });
  ok(await bob.from('members').select('id').eq('id', bob.id).single());
});

test('The film service answers members only', async () => {
  for (const c of [anon, carol]) assert.equal((await c.functions.invoke('films', { body: { search: 'cure' } })).error?.context?.status, 403);
  const { error } = await bob.functions.invoke('films', { body: { search: '' } });
  assert.equal(error, null);
});

test('When a person leaves, their diary and notes go, and their posts stay', async () => {
  sql(`delete from auth.users where id = '${alice.id}'`);
  assert.equal(sql(`select count(*) from public.private_notes where member_id = '${alice.id}'`), '0');
  assert.equal(sql(`select count(*) from public.viewings where member_id = '${alice.id}'`), '0');
  assert.equal(sql(`select author_id is null from public.posts where id = '${post}'`), 't');
});
