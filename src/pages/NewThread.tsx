import { DiscussionEditor } from '../DiscussionText';
import { Button, Checkbox, Field, SegmentedControl, TextInput } from '@tangible/ui';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { lengthError } from '../textLimits';
import { useUnsavedChanges } from '../useUnsavedChanges';
import { CategoryChip, Columns, focusFirstInvalid, NotFound, Panel, Poster, ThreadLink, useAct, useDetails, useTitle } from '../components';
import { FilmStep, FilmStepHeader } from './FilmStep';
import { usePerson } from './Person';
import type { Film, Person, Category } from '../types';
import { useStore } from '../store';

export function NewThread() {
  const [params] = useSearchParams();
  const { data, film } = useStore();
  const personId = params.get('person');
  const person = usePerson(personId);
  const logId = params.get('log');
  const log = data.logs.find(l => l.id === logId);
  const id = log?.filmId ?? params.get('film');
  const selected = id ? film(id) : undefined;
  useTitle('Start a discussion');
  if (personId) {
    if (person.isLoading) return <p role="status">Loading person…</p>;
    if (!person.data || id) return <NotFound what="This person" />;
    return <NewThreadForm key={params.toString()} person={person.data} />;
  }
  if (logId && !log) return <NotFound what="This log" />;
  if (!selected) return <FilmStep title="Start a discussion" />;
  return <NewThreadForm key={params.toString()} film={selected} note={log?.note} />;
}

function NewThreadForm({ film, person, note }: { film?: Film; person?: Person; note?: string }) {
  const [params] = useSearchParams();
  const from = params.get('category');
  const [category, setCategory] = useState<Category | ''>(from === 'casual' || from === 'serious' ? from : '');
  const { addThread, threadsFor, data } = useStore();
  const navigate = useNavigate();
  const { busy, act } = useAct();
  useDetails(film ? [film.id] : []);
  const [title, setTitle] = useState('');
  const [titleSpoiler, setTitleSpoiler] = useState(false);
  const [body, setBody] = useState(note ?? '');
  const [tried, setTried] = useState(false);
  const dirty = !!title.trim() || titleSpoiler || body !== (note ?? '');
  const { warning, markSaved } = useUnsavedChanges(dirty, 'Leaving now will discard your discussion draft.');
  const existing = (film ? threadsFor(film.id) : data.threads.filter(t => t.person?.id === person?.id))
    .filter(t => !category || t.category === category);
  const titleError = lengthError(title, 'title') ?? (tried && !title.trim() ? 'Enter a title.' : '');
  const bodyError = lengthError(body, 'body') ?? (tried && !body.trim() ? 'Write something in the body.' : '');

  const post = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (busy) return;
    if (!category || titleError || bodyError || !title.trim() || !body.trim()) return focusFirstInvalid(e.currentTarget as HTMLFormElement);
    void act(async () => {
      const id = await addThread(title.trim(), film ? { filmId: film.id } : { person: person! }, body.trim(), titleSpoiler, category);
      markSaved();
      navigate(`/discussion/${id}`);
    });
  };

  return (
    <Columns
      side={existing.length > 0 && (
        <Panel title="Already being discussed">
          <ul className="list">{existing.slice(0, 5).map((t) => <li key={t.id}><CategoryChip category={t.category} /> <ThreadLink thread={t} /></li>)}</ul>
        </Panel>
      )}
    >
      <form className="stack" onSubmit={post} noValidate>
        {warning}
        <FilmStepHeader title="Start a discussion" busy={busy} />
        {film ? <div className="film-head">
          <Poster film={film} />
          <div className="stack-xs">
            <h2 className="log-title">{film.title} <span className="light">{film.year}</span></h2>
            {film.director && <p className="light">Directed by {film.director}</p>}
          </div>
        </div> : <h2 className="log-title">{person?.name}</h2>}
        <div className="stack-xs">
          <strong>Category</strong>
          <SegmentedControl aria-label="Discussion category" variant="outline" value={category}
            onValueChange={value => setCategory(value as Category)}>
            <SegmentedControl.Item value="casual">Casual</SegmentedControl.Item>
            <SegmentedControl.Item value="serious">Serious</SegmentedControl.Item>
          </SegmentedControl>
          <p className="meta">Choose Casual for quick reactions or Serious for in-depth discussion. You can’t change the category after posting.</p>
          {tried && !category && <p role="alert">Choose a discussion category.</p>}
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
