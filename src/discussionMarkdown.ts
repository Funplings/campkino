import MarkdownIt from 'markdown-it';
import { Schema } from 'prosemirror-model';
import { defaultMarkdownParser, MarkdownParser, schema as base } from 'prosemirror-markdown';

export function webLink(value: string) {
  if (!/^https?:\/\//i.test(value)) return false;
  try { return !!new URL(value).hostname; } catch { return false; }
}

// Use the same restricted document model for editing, pasting and reading.
export const schema = new Schema({
  nodes: base.spec.nodes.remove('image').remove('heading').remove('horizontal_rule'),
  marks: base.spec.marks.update('link', {
    ...base.marks.link.spec,
    parseDOM: [{ tag: 'a[href]', getAttrs: el => {
      const href = el.getAttribute('href') ?? '';
      return webLink(href) ? { href } : false;
    } }],
    toDOM: mark => ['a', {
      href: webLink(mark.attrs.href) ? mark.attrs.href : undefined,
      target: '_blank', rel: 'noopener noreferrer ugc',
    }, 0],
  }),
});

const markdown = new MarkdownIt('commonmark', { html: false, linkify: true })
  .disable(['image', 'heading', 'lheading', 'hr'])
  .enable('linkify');
markdown.validateLink = webLink;
markdown.linkify.set({ fuzzyEmail: false, fuzzyLink: false });
const tokens = { ...defaultMarkdownParser.tokens };
for (const name of ['heading', 'image', 'hr']) delete tokens[name];
tokens.softbreak = { node: 'hard_break' };
export const parser = new MarkdownParser(schema, markdown, tokens);
