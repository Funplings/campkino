import test from 'node:test';
import assert from 'node:assert/strict';
import { repliesFor } from '../src/activity.ts';

const post = (id, authorId, at, replyTo) => ({ id, authorId, at, replyTo });
const threads = [
  { id: 'mine', posts: [post('a', 'me', 1), post('b', 'you', 2), post('c', 'third', 3, 'b'), post('d', 'me', 4, 'b'), post('e', 'you', 5, 'a')] },
  { id: 'other', posts: [post('f', 'you', 6), post('g', 'me', 7), post('h', 'you', 8, 'g'), post('i', 'third', 9)] },
];

test('Activity includes top-level and direct replies exactly once, newest first', () => {
  assert.deepEqual(repliesFor(threads, 'me').map(({ post, direct }) => [post.id, direct]),
    [['h', true], ['e', false], ['b', false]]);
});

test('A nested reply belongs to the parent author, not every participant', () => {
  assert.deepEqual(repliesFor(threads, 'you').map(({ post }) => post.id), ['i', 'g', 'd', 'c']);
  assert.deepEqual(repliesFor(threads, 'third'), []);
  assert.deepEqual(repliesFor(threads, 'newcomer'), []);
});
