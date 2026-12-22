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
const TABLES = ['members', 'films', 'threads', 'thread_films', 'posts', 'viewings', 'private_notes', 'film_ratings', 'legacy_film_ratings', 'watchlist', 'thread_follows', 'reply_reads', 'talk_flags', 'invites', 'invite_links'];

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

let alice, bob, carol, film, note, viewing, thread, post;

before(async () => {
  sql(`insert into public.invites (email, owner) values ('${address('alice')}', true), ('${address('bob')}', false), ('${address('carol')}', false), ('${address('mallory')}', false)`);
  [alice, bob, carol] = await Promise.all(['alice', 'bob', 'carol'].map(signIn));
  ok(await alice.rpc('join_site', { name: `Alice ${run}` }));
  ok(await bob.rpc('join_site', { name: `Bob ${run}` }));
  // Carol signed in but did not finish joining, so Carol is not a member.

  film = ok(await alice.rpc('add_film', { title: `Test film ${run}`, year: 1974 }));
  viewing = randomUUID(); note = `secret ${run}`;
  ok(await alice.rpc('save_viewing', { viewing_id: viewing, film_id: film, seen_on: '2026-01-02', note, talk: true }));
  thread = randomUUID();
  ok(await alice.rpc('start_thread', { thread_id: thread, title: 'Does it end well?', film_ids: [film], body: 'I say no.' }));
  post = ok(await alice.from('posts').select().eq('thread_id', thread).single()).id;
});

after(() => {
  sql(`delete from auth.users where email like '%-${run}@example.test';
       delete from public.invites where email like '%-${run}@example.test';
       delete from public.threads where author_id is null and title = 'Does it end well?';
       delete from public.films f where title like '%${run}%' and not exists (select 1 from public.viewings v where v.film_id = f.id) and not exists (select 1 from public.thread_films t where t.film_id = f.id);`);
});

test('Every table has row level security, and strangers have no grants', () => {
  assert.equal(sql(`select string_agg(relname, ',') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`), '');
  assert.equal(sql(`select count(*) from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'PUBLIC')`), '0');
  assert.equal(sql(`select count(*) from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'PUBLIC')`), '0');
  assert.equal(sql(`select count(*) from pg_proc p where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and has_function_privilege('anon', p.oid, 'execute')`), '0');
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
  no(await carol.rpc('start_thread', { thread_id: randomUUID(), title: 'x', film_ids: [film], body: 'x' }), 'non-member starts a thread');
});

test('Nobody gets an account without an invite', async () => {
  const { error } = await anon.auth.signInWithOtp({ email: address('nobody') });
  assert.ok(error);
  const { error: e2 } = await anon.auth.signUp({ email: address('nobody'), password: randomUUID() });
  assert.ok(e2);
  assert.equal(sql(`select count(*) from auth.users where email = '${address('nobody')}'`), '0');
});

test('A password set by someone else does not open an invited account', async () => {
  const password = randomUUID();
  const c = createClient(URL_, PUBLIC, off);
  await c.auth.signUp({ email: address('mallory'), password }); // the attacker, with the friend's address
  const friend = await signIn('mallory');                        // the friend opens the emailed link
  ok(await friend.rpc('join_site', { name: `Friend ${run}` }));
  const { data } = await c.auth.signInWithPassword({ email: address('mallory'), password });
  if (data.session) {
    for (const t of TABLES) no(await c.from(t).select(), `password session reads ${t}`);
    no(await c.from('posts').insert({ thread_id: thread, body: 'spam' }).select(), 'password session posts');
  }
});

test('Members can read threads, and see who saw a film', async () => {
  assert.equal(ok(await bob.from('posts').select().eq('thread_id', thread)).length, 1);
  assert.equal(ok(await bob.from('viewings').select().eq('id', viewing)).length, 1);
  assert.equal(ok(await bob.from('talk_flags').select().eq('film_id', film)).length, 1);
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
  ok(await bob.rpc('save_viewing', { viewing_id: v, film_id: film, seen_on: '2026-01-03', note: `bob ${run}`, talk: false }));
  assert.equal(ok(await alice.from('private_notes').select().eq('viewing_id', v)).length, 0);
});

test('Private notes: nobody else changes them, deletes them, or takes them', async () => {
  no(await bob.from('private_notes').update({ body: 'x' }).eq('viewing_id', viewing).select(), 'change');
  no(await bob.from('private_notes').delete().eq('viewing_id', viewing).select(), 'delete');
  no(await bob.from('private_notes').insert({ viewing_id: viewing, body: 'x' }).select(), 'write on another diary entry');
  no(await bob.from('private_notes').upsert({ viewing_id: viewing, body: 'x' }).select(), 'overwrite');
  no(await bob.from('viewings').update({ member_id: bob.id }).eq('id', viewing).select(), 'take the diary entry');
  no(await bob.from('viewings').delete().eq('id', viewing).select(), 'delete the diary entry');
  assert.ok((await bob.rpc('save_viewing', { viewing_id: viewing, film_id: film, seen_on: '2026-01-01', note: 'x', talk: false })).error);
  assert.equal(ok(await alice.from('private_notes').select().eq('viewing_id', viewing))[0].body, note);
});

test('Tags: only the author reads and changes them', async () => {
  const v = randomUUID(), tag = `tag ${run}`;
  const save = (c, tags, words = '') => c.rpc('save_viewing', { viewing_id: v, film_id: film, seen_on: '2026-01-04', note: words, talk: false, tags });
  const mine = async () => ok(await alice.from('private_notes').select('body, tags').eq('viewing_id', v));
  // Tags without a note, then with one, then neither.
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
  no(await bob.from('talk_flags').insert({ film_id: film, member_id: alice.id }).select(), 'flag as Alice');
  no(await bob.from('talk_flags').delete().eq('member_id', alice.id).select(), 'remove the flag of Alice');
  no(await bob.from('thread_films').insert({ thread_id: thread, film_id: film }).select(), 'change the films of another thread');
});

test('Nobody changes posts, threads or films of others', async () => {
  for (const [t, id, to] of [['posts', post, { body: 'x' }], ['threads', thread, { title: 'x' }], ['films', film, { title: 'x' }]]) {
    no(await bob.from(t).update(to).eq('id', id).select(), `change ${t}`);
    no(await bob.from(t).delete().eq('id', id).select(), `delete ${t}`);
  }
  no(await bob.from('films').insert({ title: 'x', year: 2000, poster: '/x.jpg' }).select(), 'set a poster');
});

test('Favorite films are ordered, distinct, and editable only by their owner', async () => {
  const other = ok(await alice.rpc('add_film', { title: `Second favorite ${run}`, year: 2000 }));
  const picks = { favorite_1: other, favorite_2: film };
  ok(await bob.from('members').update(picks).eq('id', bob.id).select().single());
  assert.deepEqual(ok(await alice.from('members').select('favorite_1,favorite_2').eq('id', bob.id).single()), picks);
  no(await alice.from('members').update({ favorite_1: null }).eq('id', bob.id).select(), 'edit another member’s favorites');
  no(await bob.from('members').update({ favorite_4: film }).eq('id', bob.id).select(), 'duplicate a favorite');
  no(await bob.from('members').update({ favorite_3: randomUUID() }).eq('id', bob.id).select(), 'favorite an unknown film');
  ok(await bob.from('members').update({ favorite_1: null, favorite_2: null }).eq('id', bob.id));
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

test('Only the owner sees and makes invites', async () => {
  no(await bob.from('invites').select(), 'Bob reads the addresses');
  no(await bob.from('invites').insert({ email: address('pal') }).select(), 'Bob invites');
  ok(await alice.from('invites').insert({ email: address('pal') }).select());
  no(await alice.from('invites').insert({ email: address('pal2'), owner: true }).select(), 'make another owner');
  assert.ok(ok(await alice.from('invites').select()).some((i) => i.email === address('pal')));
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
  assert.equal((await signUpWithLink('dave', link.code)).error, null);
  const dave = await signIn('dave');
  ok(await dave.rpc('join_site', { name: `Dave ${run}`, code: link.code }));
  assert.equal(ok(await dave.from('members').select('invited_by').eq('id', dave.id).single()).invited_by, alice.id);
  const used = ok(await alice.from('invite_links').select().eq('code', link.code).single());
  assert.ok(used.used_by === dave.id && used.used_at);
  // The same link does not work again.
  assert.ok((await signUpWithLink('erin', link.code)).error, 'a used link makes an account');
  assert.equal(sql(`select count(*) from auth.users where email = '${address('erin')}'`), '0');
});

test('A link that is old, unknown, or from a member who was shut out does not work', async () => {
  assert.ok((await signUpWithLink('frank', 'not-a-code')).error, 'an unknown code');
  const [old, shut] = ok(await alice.rpc('make_invite_links', { how_many: 2 }));
  sql(`update public.invite_links set expires_at = now() - interval '1 minute' where code = '${old.code}'`);
  assert.ok((await signUpWithLink('frank', old.code)).error, 'an old link');
  sql(`update public.members set active = false where id = '${alice.id}'`);
  assert.ok((await signUpWithLink('frank', shut.code)).error, 'a link from a member who was shut out');
  sql(`update public.members set active = true where id = '${alice.id}'`);
  assert.equal(sql(`select count(*) from auth.users where email = '${address('frank')}'`), '0');
});

test('A Google account needs an invite link to join', async () => {
  // Google checked the address, so the account is made. Joining still needs an invite.
  // Supabase's admin tools mark every account as email, so this makes the account the way that Google sign-in does.
  sql(`insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
         created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
       values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', '${address('gus')}', now(),
         '{"provider":"google","providers":["google"]}', '{}', now(), now(), '', '', '', '')`);
  const gus = await signIn('gus');
  assert.ok((await gus.rpc('join_site', { name: `Gus ${run}` })).error, 'join without an invite');
  assert.ok((await gus.rpc('join_site', { name: `Gus ${run}`, code: 'not-a-code' })).error, 'join with an unknown code');
  for (const t of TABLES) no(await gus.from(t).select(), `Google account without an invite reads ${t}`);
  const link = ok(await alice.rpc('make_invite_links', { how_many: 1 }))[0];
  ok(await gus.rpc('join_site', { name: `Gus ${run}`, code: link.code }));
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
      thread_id: id, title: 'Does it end well?', film_ids: [film], body: 'Yes.', title_spoiler: flag,
    }));
    assert.equal(await read(id), flag);
  }
});

test('Following and read state are private to the active account', async () => {
  const id = randomUUID();
  ok(await bob.from('posts').insert({ id, thread_id: thread, body: 'A response', reply_to: post }));
  for (const [table, column, value] of [['thread_follows', 'thread_id', thread], ['reply_reads', 'post_id', id]]) {
    const save = c => c.from(table).upsert([{ [column]: value }], { ignoreDuplicates: true });
    const list = c => c.from(table).select().eq(column, value);
    no(await carol.from(table).insert({ [column]: value }), 'non-member writes ' + table);
    no(await bob.from(table).insert({ member_id: alice.id, [column]: value }), 'writing for another member');
    ok(await save(alice));
    ok(await save(alice));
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
  ok(await bob.rpc('start_thread', { thread_id: other, title: 'Does it end well?', film_ids: [film], body: 'Yes.' }));
  ok(await bob.from('posts').insert({ thread_id: thread, body: 'I agree', reply_to: post }).select());
  no(await bob.from('posts').insert({ thread_id: other, body: 'x', reply_to: post }).select(), 'reply across threads');
  no(await bob.from('posts').insert({ thread_id: other, body: '  ' }).select(), 'empty post');
  assert.ok((await bob.rpc('start_thread', { thread_id: randomUUID(), title: 'x', film_ids: [], body: 'x' })).error);
});

test('A discussion is made whole or not at all', async () => {
  no(await bob.from('threads').insert({ id: randomUUID(), title: 'No film and no post' }).select(), 'thread row on its own');
  const id = randomUUID();
  assert.ok((await bob.rpc('start_thread', { thread_id: id, title: 'x', film_ids: [film], body: '  ' })).error, 'empty opening post');
  assert.ok((await bob.rpc('start_thread', { thread_id: id, title: 'x', film_ids: [randomUUID()], body: 'x' })).error, 'unknown film');
  assert.equal(sql(`select count(*) from public.threads where id = '${id}'`), '0');
  assert.ok((await carol.rpc('start_thread', { thread_id: id, title: 'x', film_ids: [film], body: 'x' })).error, 'non-member starts a thread');
  ok(await bob.rpc('start_thread', { thread_id: id, title: 'Does it end well?', film_ids: [film], body: 'x' }));
  assert.equal(sql(`select t.author_id = '${bob.id}' and p.author_id = '${bob.id}' from public.threads t join public.posts p on p.thread_id = t.id where t.id = '${id}'`), 't');
});

test('A discussion belongs to exactly one film', async () => {
  const second = ok(await bob.rpc('add_film', { title: `Second test film ${run}`, year: 1981 }));
  assert.ok((await bob.rpc('start_thread', { thread_id: randomUUID(), title: 'x', film_ids: [film, second], body: 'x' })).error, 'two films');
  no(await alice.from('thread_films').insert({ thread_id: thread, film_id: second }).select(), 'add a second film later');
});

test('A flag disappears for others after 14 days', async () => {
  sql(`update public.talk_flags set created_at = now() - interval '15 days' where film_id = '${film}' and member_id = '${alice.id}'`);
  no(await bob.from('talk_flags').select().eq('film_id', film).eq('member_id', alice.id), 'old flag');
  ok(await alice.rpc('save_viewing', { viewing_id: viewing, film_id: film, seen_on: '2026-01-02', note, talk: true }));
  assert.equal(ok(await bob.from('talk_flags').select().eq('film_id', film).eq('member_id', alice.id)).length, 1);
});

test('A diary import adds each entry one time', async () => {
  const entries = [{ title: `Test film ${run}`, year: 1974, date: '2025-05-05', note: 'imported', tags: ['cinema', 'rewatch'] }, { title: `New ${run}`, year: 1999, date: '2025-05-06', note: '' }];
  assert.equal(ok(await bob.rpc('import_viewings', { entries })), 2);
  assert.equal(ok(await bob.rpc('import_viewings', { entries })), 0);
  assert.equal(ok(await alice.from('private_notes').select().eq('body', 'imported').eq('member_id', bob.id)).length, 0);
  assert.deepEqual(ok(await bob.from('private_notes').select('tags').eq('body', 'imported')), [{ tags: ['cinema', 'rewatch'] }]);
});

test('A member that the owner shuts out reads nothing', async () => {
  sql(`update public.members set active = false where id = '${bob.id}'`);
  for (const t of TABLES) no(await bob.from(t).select(), `former member reads ${t}`);
  no(await bob.from('posts').insert({ thread_id: thread, body: 'x' }).select(), 'former member posts');
  sql(`update public.members set active = true where id = '${bob.id}'`);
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
