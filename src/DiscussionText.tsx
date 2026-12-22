import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@tangible/ui';
import { DOMSerializer, Slice } from 'prosemirror-model';
import { defaultMarkdownSerializer } from 'prosemirror-markdown';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { LinkTool } from './LinkTool';
import { parser, schema } from './discussionMarkdown';
import { active, format, plugins } from './discussionCommands';
import 'prosemirror-view/style/prosemirror.css';
import './DiscussionText.css';

const serializer = DOMSerializer.fromSchema(schema);

export function DiscussionText({ body }: { body: string }) {
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    container.current?.replaceChildren(serializer.serializeFragment(parser.parse(body).content));
  }, [body]);
  return <div ref={container} className="prose discussion-text" />;
}

const tools = [
  ['strong', 'Bold', <strong>B</strong>],
  ['em', 'Italic', <em>I</em>],
  ['link', 'Insert link', <Icon name="link" size="sm" aria-hidden />],
  ['code_block', 'Code block', <span>&lt;/&gt;</span>],
  ['blockquote', 'Quote', <span className="quote-icon">“</span>],
  ['bullet_list', 'Bulleted list', <ListIcon />],
  ['ordered_list', 'Numbered list', <ListIcon numbered />],
] as const;

function ListIcon({ numbered = false }) {
  return <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
    <path d="M8 4h10M8 10h10M8 16h10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    {[4, 10, 16].map((y, i) => numbered
      ? <text key={y} x="1" y={y + 2} fontSize="7" fontWeight="bold" fill="currentColor">{i + 1}</text>
      : <circle key={y} cx="3" cy={y} r="1.5" fill="currentColor" />)}
  </svg>;
}

type Props = {
  label: string;
  initial?: string;
  disabled: boolean;
  focus?: boolean;
  onChange: (value: string) => void;
  error?: string;
  children?: ReactNode;
};

export function DiscussionEditor({ label, initial = '', disabled, focus, onChange, error, children }: Props) {
  const reply = !!children;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const [state, setState] = useState<EditorState>();
  const errorId = useId();
  // While posting, the text can't change, but the editor stays editable: a
  // contenteditable that turns off drops focus to the page (Ctrl+Enter posts
  // from here).
  const busy = useRef(disabled);
  busy.current = disabled;
  useLayoutEffect(() => {
    const editor = new EditorView(host.current, {
      state: EditorState.create({ doc: parser.parse(initial), plugins: plugins() }),
      dispatchTransaction(tr) {
        if (busy.current && tr.docChanged) return;
        const next = editor.state.apply(tr);
        editor.updateState(next);
        setState(next);
        if (tr.docChanged) onChange(next.doc.textContent.trim() ? defaultMarkdownSerializer.serialize(next.doc) : '');
      },
      handleKeyDown(view, event) {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && reply) {
          view.dom.closest('form')?.requestSubmit();
          return true;
        }
        return false;
      },
      handleDOMEvents: {
        paste(view, event) {
          event.preventDefault();
          const text = event.clipboardData?.getData('text/plain');
          if (!text || !view.editable) return true;
          const tr = view.state.tr;
          if (view.state.selection.$from.parent.type.spec.code) tr.insertText(text);
          else {
            const doc = parser.parse(text);
            const inline = doc.childCount === 1 && doc.firstChild?.type === schema.nodes.paragraph;
            tr.replaceSelection(inline ? Slice.maxOpen(doc.content) : new Slice(doc.content, 0, 0));
          }
          view.dispatch(tr.scrollIntoView());
          return true;
        },
        drop(_, event) { event.preventDefault(); return true; },
      },
    });
    view.current = editor;
    setState(editor.state);
    return () => { editor.destroy(); view.current = null; };
  }, [initial, onChange, reply]);

  useLayoutEffect(() => { if (focus) view.current?.focus(); }, [focus]);

  useLayoutEffect(() => {
    view.current?.setProps({
      attributes: {
        class: 'discussion-text', role: 'textbox', 'aria-label': label, 'aria-multiline': 'true',
        'aria-invalid': String(!!error), 'data-placeholder': reply ? 'Write a reply…' : '',
        ...(disabled ? { 'aria-readonly': 'true' } : {}),
        ...(error ? { 'aria-describedby': errorId } : {}),
      },
    });
  }, [disabled, label, error, reply, errorId]);

  function run(name: string) {
    const editor = view.current!;
    format(name)(editor.state, editor.dispatch);
    editor.focus();
  }

  const code = state && active(state, 'code_block');
  return <div className="discussion-editor stack-sm">
    <div ref={host} className="editor-surface" />
    {error && <span id={errorId} role="alert" className="meta">{error}</span>}
    <div className="reply-controls">
      <div className="formatting" role="group" aria-label="Text formatting">
        {tools.map(([name, title, icon]) => {
          const button = <button key={name} type="button" title={title} aria-label={title}
            disabled={disabled || (code && name !== 'code_block')}
            aria-pressed={!!state && active(state, name)} onMouseDown={e => e.preventDefault()} onClick={name === 'link' ? undefined : () => run(name)}>
            {icon}
          </button>;
          return name === 'link' ? <LinkTool key={name} view={view}>{button}</LinkTool> : button;
        })}
      </div>
      {children}
    </div>
  </div>;
}
