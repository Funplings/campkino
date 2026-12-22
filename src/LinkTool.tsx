import { useState, type ReactElement, type RefObject } from 'react';
import { Button, Popover } from '@tangible/ui';
import { TextSelection, type EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { schema } from './discussionMarkdown';

const link = schema.marks.link;

function linkDraft({ selection, doc }: EditorState) {
  // Select All includes the outer document boundaries.
  const range = TextSelection.between(selection.$from, selection.$to);
  const { $from, empty } = range;
  let { from, to } = range;
  const mark = link.isInSet($from.nodeAfter?.marks ?? []) ||
    (empty && link.isInSet($from.nodeBefore?.marks ?? []));
  if (empty && mark) {
    while (from > $from.start() && mark.isInSet(doc.resolve(from).nodeBefore?.marks ?? [])) from--;
    while (to < $from.end() && mark.isInSet(doc.resolve(to).nodeAfter?.marks ?? [])) to++;
  }
  const text = doc.textBetween(from, to, ' ');
  const url = mark ? mark.attrs.href : /^(?:https?:\/\/|www\.)\S+$/i.test(text) ? text : '';
  return { from, to, text, url, linked: doc.rangeHasMark(from, to, link) };
}

export function LinkTool({ view, children }: { view: RefObject<EditorView | null>; children: ReactElement }) {
  const [draft, setDraft] = useState<ReturnType<typeof linkDraft> | null>(null);

  function close() {
    setDraft(null);
    requestAnimationFrame(() => view.current?.focus());
  }

  function apply(remove = false) {
    const editor = view.current;
    if (!editor || !draft) return;
    const { from, to } = draft;
    const tr = editor.state.tr;
    let end = to;
    if (remove) tr.removeMark(from, to, link);
    else {
      const url = draft.url.trim();
      if (!url) return;
      const href = (/^https?:\/\//i.test(url) ? url : 'https://' + url.replace(/^\/\//, '')).replace(/\s/g, '%20');
      const label = draft.text.trim() || url;
      if (label !== tr.doc.textBetween(from, to, ' ')) {
        tr.insertText(label, from, to);
        end = from + label.length;
      }
      tr.addMark(from, end, link.create({ href }));
    }
    tr.setSelection(TextSelection.create(tr.doc, end));
    editor.dispatch(tr.removeStoredMark(link).scrollIntoView());
    close();
  }

  return <Popover open={!!draft} onOpenChange={open => setDraft(open ? linkDraft(view.current!.state) : null)}>
    <Popover.Trigger asChild>{children}</Popover.Trigger>
    <Popover.Content side="top" align="center" sideOffset={8} aria-label="Link" modal initialFocus={1} className="link-popup">
      {draft && <div className="editor-link" onKeyDown={e => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.nativeEvent.isComposing) {
          e.preventDefault();
          apply();
        }
      }}>
        <label>Text<input placeholder="Link text" value={draft.text}
          onChange={e => setDraft({ ...draft, text: e.target.value })} /></label>
        <label>URL<input inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="example.com/…" value={draft.url}
          onChange={e => setDraft({ ...draft, url: e.target.value })} /></label>
        <div className="link-actions">
          {draft.linked && <Button type="button" label="Unlink" variant="ghost" onClick={() => apply(true)} />}
          <Button type="button" label="Cancel" variant="outline" onClick={close} />
          <Button type="button" label="Save" theme="primary" disabled={!draft.url.trim()} onClick={() => apply()} />
        </div>
      </div>}
    </Popover.Content>
  </Popover>;
}
