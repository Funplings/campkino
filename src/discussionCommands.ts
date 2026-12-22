import { baseKeymap, chainCommands, exitCode, lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { InputRule, inputRules, textblockTypeInputRule, undoInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import { liftListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import type { Command, EditorState } from 'prosemirror-state';
import { schema, webLink } from './discussionMarkdown';

const { nodes, marks } = schema;

function ancestor(state: EditorState, name: string) {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type === nodes[name]) return depth;
  }
  return 0;
}

export function active(state: EditorState, name: string) {
  const { from, to, empty, $from } = state.selection;
  if (!marks[name]) return !!ancestor(state, name);
  return empty ? !!marks[name].isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark(from, to, marks[name]);
}

export function format(name: string): Command {
  return (state, dispatch) => {
    if (marks[name]) return toggleMark(marks[name])(state, dispatch);
    if (name === 'code_block') return setBlockType(active(state, name) ? nodes.paragraph : nodes.code_block)(state, dispatch);
    if (name === 'blockquote') return (active(state, name) ? lift : wrapIn(nodes.blockquote))(state, dispatch);
    if (active(state, name)) return liftListItem(nodes.list_item)(state, dispatch);
    const other = ancestor(state, name === 'bullet_list' ? 'ordered_list' : 'bullet_list');
    if (!other) return wrapInList(nodes[name])(state, dispatch);
    dispatch?.(state.tr.setNodeMarkup(state.selection.$from.before(other), nodes[name]));
    return true;
  };
}

function emphasis(pattern: RegExp, name: string) {
  return new InputRule(pattern, (state, match, start, end) => {
    const text = match[1];
    return state.tr.insertText(text, start, end).addMark(start, start + text.length, marks[name].create()).removeStoredMark(marks[name]);
  });
}

export function plugins() {
  return [
    history(),
    inputRules({ rules: [
      wrappingInputRule(/^>\s$/, nodes.blockquote),
      wrappingInputRule(/^[-*+]\s$/, nodes.bullet_list),
      wrappingInputRule(/^(\d+)\.\s$/, nodes.ordered_list, match => ({ order: Number(match[1]) })),
      textblockTypeInputRule(/^`{3}$/, nodes.code_block),
      emphasis(/\*\*([^*]+)\*\*$/, 'strong'),
      emphasis(/(?<!\*)\*([^*]+)\*$/, 'em'),
      new InputRule(/\[([^\]]+)\]\((https?:\/\/[^\s]+)\)$/, (state, match, start, end) => {
        if (!webLink(match[2])) return null;
        return state.tr.insertText(match[1], start, end)
          .addMark(start, start + match[1].length, marks.link.create({ href: match[2] })).removeStoredMark(marks.link);
      }),
    ] }),
    keymap({
      'Mod-b': format('strong'), 'Mod-i': format('em'),
      'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo,
      Backspace: undoInputRule, Enter: splitListItem(nodes.list_item),
      'Shift-Enter': chainCommands(exitCode, (state, dispatch) => {
        dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
        return true;
      }),
    }),
    keymap(baseKeymap),
  ];
}
