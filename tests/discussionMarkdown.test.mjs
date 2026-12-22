import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultMarkdownSerializer } from 'prosemirror-markdown';
import { parser } from '../src/discussionMarkdown.ts';

test('discussion formatting survives saving and loading', () => {
  const doc = parser.parse('**Bold** and *italic* [film](https://example.com)\nsecond line\n\n> quote\n\n~~~\n<div>\n~~~\n\n- one\n- two\n\n1. first\n2. last');
  const saved = parser.parse(defaultMarkdownSerializer.serialize(doc));
  assert.deepEqual(saved.children.map(node => node.type.name), ['paragraph', 'blockquote', 'code_block', 'bullet_list', 'ordered_list']);
  assert.equal(saved.child(2).textContent, '<div>');
  assert.deepEqual(saved.firstChild.children.flatMap(n => n.marks.map(m => m.type.name)), ['strong', 'em', 'link']);
  assert(saved.firstChild.children.some(node => node.type.name === 'hard_break'));
});

test('only web links can be opened and pasted images and HTML cannot embed content', () => {
  const doc = parser.parse('![cover](https://example.com/a.jpg) <img src=x> [click](javascript:alert(1)) [data](data:text/html,test) https://example.org');
  const links = [];
  doc.descendants(node => {
    assert.notEqual(node.type.name, 'image');
    for (const mark of node.marks) if (mark.type.name === 'link') links.push(mark.attrs.href);
  });
  assert(links.includes('https://example.org'));
  assert(links.every(link => link.startsWith('https://')));
  assert(doc.textContent.includes('<img src=x>'));
});
