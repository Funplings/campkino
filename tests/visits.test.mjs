import assert from 'node:assert/strict';
import test from 'node:test';
import { newReplies, micros, orderPosts, legacyVisits } from '../src/discussionVisits.ts';

const thread = { id: 't', posts: orderPosts('opener', [
  { id: 'reply', authorId: 'other', at: 2, micros: 2001 },
  { id: 'opener', authorId: 'other', at: 2, micros: 2002 },
  { id: 'mine', authorId: 'me', at: 3 },
]) };

test('The explicit opener stays first and only newer replies by others count', () => {
  assert.equal(thread.posts[0].id, 'opener');
  assert.equal(micros('1970-01-01T00:00:00.002001Z'), 2001);
  assert.deepEqual(newReplies(thread, 'me', 2000).map(p => p.id), ['reply']);
  assert.deepEqual(newReplies(thread, 'me', 2001), []);
  assert.deepEqual(newReplies(thread, 'me'), []);
});

test('Old browser visits never replace server reads or include later posts', () => {
  const visits = JSON.stringify([['t', 2]]);
  assert.deepEqual(legacyVisits(visits, [thread], new Map()), ['reply']);
  assert.deepEqual(legacyVisits(visits, [thread], new Map([['t', 1]])), []);
});
