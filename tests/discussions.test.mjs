import assert from 'node:assert/strict';
import test from 'node:test';
import { searchThreads } from '../src/search.ts';

const thread = {
  filmIds: ['one'], title: 'City lights', titleSpoiler: true,
  posts: [
    { id: 'a', at: 1, body: 'Where was this filmed?' },
    { id: 'b', at: 2, body: 'Paris, near the café' },
    { id: 'c', at: 3, body: 'That café closed last year', replyTo: 'b' },
    { id: 'd', at: 4, body: 'Thanks!' },
  ],
};
const results = q => searchThreads([thread], q, () => 'Cléo from 5 to 7');

test('Search links to the newest matching reply and keeps the latest activity separate', () => {
  const matches = results(' CAFE ');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].matchingReply.id, 'c');
  assert.equal(matches[0].latest.id, 'd');
  assert.equal(results('paRis')[0].matchingReply.id, 'b');
});

test('Title, opener, film and empty searches do not invent reply matches', () => {
  for (const q of ['city lights', 'filmed', 'cleo', '']) {
    assert.equal(results(q)[0].thread, thread);
    assert.equal(results(q)[0].matchingReply, undefined);
  }
  assert.deepEqual(results('missing'), []);
  assert.deepEqual(searchThreads([], 'cleo', () => 'Cléo'), []);
});
