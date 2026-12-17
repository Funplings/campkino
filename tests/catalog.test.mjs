import assert from 'node:assert/strict';
import test from 'node:test';
import { validCatalog } from '../supabase/functions/films/catalog.ts';
import { tmdbWith } from '../supabase/functions/films/tmdb.ts';

function service(t, respond) {
  t.mock.method(globalThis, 'fetch', async url => Response.json(respond(new URL(url))));
  return tmdbWith('test');
}

const movie = { id: 42, title: 'A Film', release_date: '1997-02-03', poster_path: '/film.jpg', vote_average: 9 };

test('Discovery browses one page without importing films or exposing TMDB scores', async t => {
  const tmdb = service(t, ({ pathname, searchParams }) => {
    assert.equal(pathname, '/3/discover/movie');
    assert.equal(searchParams.get('include_adult'), 'false');
    assert.equal(searchParams.get('page'), '2');
    assert.equal(searchParams.get('sort_by'), 'popularity.desc');
    return { total_pages: 1001, results: [movie, { ...movie, adult: true }, { ...movie, softcore: true }, { ...movie, release_date: '' }] };
  });
  assert.deepEqual(await tmdb.catalog({ page: 2, query: '' }), {
    films: [{ tmdbId: 42, title: 'A Film', year: 1997, poster: '/film.jpg' }], more: true,
  });
});

test('Discover sends filters to TMDB and stops at the last accessible page', async t => {
  const tmdb = service(t, ({ pathname, searchParams: p }) => {
    if (pathname === '/3/genre/movie/list') return { genres: [{ id: 18, name: 'Drama' }] };
    if (pathname === '/3/configuration/countries') return [{ iso_3166_1: 'FR' }];
    if (pathname === '/3/configuration/languages') return [{ iso_639_1: 'fr' }];
    assert.equal(pathname, '/3/discover/movie');
    assert.equal(p.get('with_genres'), '18');
    assert.equal(p.get('with_origin_country'), 'FR');
    assert.equal(p.get('with_original_language'), 'fr');
    assert.equal(p.get('primary_release_date.gte'), '1990-01-01');
    assert.equal(p.get('primary_release_date.lte'), '1999-12-31');
    assert.equal(p.get('with_runtime.lte'), '89');
    return { total_pages: 1001, results: [] };
  });
  const request = { page: 500, query: '', decade: 1990, genres: ['Drama'], country: 'France', language: 'French', length: 'short' };
  assert.ok(validCatalog(request));
  assert.equal((await tmdb.catalog(request)).more, false);
  for (const page of [0, 1.5, 501, '1']) assert.ok(!validCatalog({ ...request, page }));
});

test('Title search accepts a year and retries a numeric title without a year filter', async t => {
  const queries = [];
  const tmdb = service(t, ({ pathname, searchParams: p }) => {
    assert.equal(pathname, '/3/search/movie');
    queries.push([p.get('query'), p.get('year'), p.get('page')]);
    return p.has('year') ? { results: [], total_results: 0 } : { results: [movie], total_pages: 3 };
  });
  const page = await tmdb.catalog({ page: 2, query: 'Blade Runner 2049' });
  assert.deepEqual(queries, [['Blade Runner', '2049', '2'], ['Blade Runner 2049', null, '2']]);
  assert.equal(page.films.length, 1);
  assert.ok(page.more);
});

test('Film credits include portraits and group multiple crew jobs by person', async t => {
  const director = { id: 3, name: 'Alex', profile_path: '/alex.jpg' };
  const tmdb = service(t, ({ pathname, searchParams }) => {
    assert.equal(pathname, '/3/movie/42');
    assert.equal(searchParams.get('append_to_response'), 'credits');
    return { credits: {
      cast: [{ name: 'Lee', character: 'Sam', profile_path: '/lee.jpg' }, { name: 'Pat', character: 'Jo' }],
      crew: [{ ...director, job: 'Director' }, { ...director, job: 'Writer' }, { ...director, job: 'Writer' }],
    } };
  });
  const result = await tmdb.overview(42);
  assert.deepEqual(result.cast, [
    { name: 'Lee', role: 'Sam', profile: '/lee.jpg' },
    { name: 'Pat', role: 'Jo', profile: null },
  ]);
  assert.deepEqual(result.crew, [{ name: 'Alex', role: 'Director · Writer', profile: '/alex.jpg' }]);
});
