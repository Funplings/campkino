import { DiscussionEditor } from '../DiscussionText';
import { Button, Checkbox, Field, TextInput } from '@tangible/ui';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { lengthError } from '../textLimits';
import { useUnsavedChanges } from '../useUnsavedChanges';
import { Columns, focusFirstInvalid, NotFound, Panel, Poster, ThreadLink, useAct, useDetails, useTitle } from '../components';
import { FilmStep, FilmStepHeader } from './FilmStep';
import type { Film } from '../types';
import { useStore } from '../store';

export function NewThread() {
  const [params] = useSearchParams();
  const { data, film } = useStore();
  const logId = params.get('log');
  const log = data.logs.find(l => l.id === logId);
  const id = log?.filmId ?? params.get('film');
  const selected = id ? film(id) : undefined;
  useTitle('Start a discussion');
  if (logId && !log) return <NotFound what="This log" />;
  if (!selected) return <FilmStep title="Start a discussion" />;
  return <NewThreadForm key={params.toString()} film={selected} note={log?.note} />;
}

function NewThreadForm({ film, note }: { film: Film; note?: string }) {
  const { addThread, threadsFor } = useStore();
  const navigate = useNavigate();
  const { busy, act } = useAct();
  useDetails([film.id]);
  const [title, setTitle] = useState('');
  const [titleSpoiler, setTitleSpoiler] = useState(false);
  const [body, setBody] = useState(note ?? '');
  const [tried, setTried] = useState(false);
  const dirty = !!title.trim() || titleSpoiler || body !== (note ?? '');
  const { warning, markSaved } = useUnsavedChanges(dirty, 'Leaving now will discard your discussion draft.');
  const existing = threadsFor(film.id);
  const titleError = lengthError(title, 'title') ?? (tried && !title.trim() ? 'Enter a title.' : '');
  const bodyError = lengthError(body, 'body') ?? (tried && !body.trim() ? 'Write something in the body.' : '');

  const post = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (busy) return;
    if (titleError || bodyError || !title.trim() || !body.trim()) return focusFirstInvalid(e.currentTarget as HTMLFormElement);
    void act(async () => {
      const id = await addThread(title.trim(), film.id, body.trim(), titleSpoiler);
      markSaved();
      navigate(`/discussion/${id}`);
    });
  };

  return (
    <Columns
      side={existing.length > 0 && (
        <Panel title="Already being discussed">
          <ul className="list">{existing.slice(0, 5).map((t) => <li key={t.id}><ThreadLink thread={t} /></li>)}</ul>
        </Panel>
      )}
    >
      <form className="stack" onSubmit={post} noValidate>
        {warning}
        <FilmStepHeader title="Start a discussion" busy={busy} />
        <div className="film-head">
          <Poster film={film} />
          <div className="stack-xs">
            <h2 className="log-title">{film.title} <span className="light">{film.year}</span></h2>
            {film.director && <p className="light">Directed by {film.director}</p>}
          </div>
        </div>
        <div className="stack-sm">
          <Field error={!!titleError}>
            <Field.Label>Title</Field.Label>
            <Field.Control><TextInput readOnly={busy} value={title} onChange={(e) => setTitle(e.target.value)} /></Field.Control>
            {titleError && <Field.Error>{titleError}</Field.Error>}
          </Field>
          <Checkbox label="Title contains spoilers" checked={titleSpoiler} onCheckedChange={setTitleSpoiler} disabled={busy} />
        </div>
        <div className="stack-xs">
          <strong>Body</strong>
          <DiscussionEditor label="Body" disabled={busy} initial={note} onChange={setBody} error={bodyError} />
          {note && <span className="meta">Copied from your private notes. Other members will see this text when you post.</span>}
        </div>
        <div><Button type="submit" theme="primary" label="Post discussion" loading={busy} /></div>
      </form>
    </Columns>
  );
}
