import { Button, Field, Textarea, TextInput } from '@tangible/ui';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Columns, FilmCombobox, Panel, useAct, useTitle } from '../components';
import { useStore } from '../store';

export function NewThread() {
  const [params] = useSearchParams();
  return <NewThreadForm key={params.toString()} logId={params.get('log')} filmId={params.get('film')} />;
}

function NewThreadForm({ logId, filmId }: { logId: string | null; filmId: string | null }) {
  const { data, addThread, threadsFor } = useStore();
  const navigate = useNavigate();
  const { busy, act } = useAct();
  const log = data.logs.find((l) => l.id === logId);
  const startFilm = log?.filmId ?? filmId;

  const [title, setTitle] = useState('');
  // Each discussion belongs to one film.
  const [film, setFilm] = useState(startFilm && data.films.some((f) => f.id === startFilm) ? startFilm : undefined);
  const [body, setBody] = useState(log?.note ?? '');
  const [tried, setTried] = useState(false);
  useTitle('Start a discussion');

  const existing = film ? threadsFor(film) : [];
  const missing = { title: tried && !title.trim(), film: tried && !film, body: tried && !body.trim() };

  const post = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!title.trim() || !film || !body.trim()) return;
    void act(async () => navigate(`/discussion/${await addThread(title, film, body)}`));
  };

  return (
    <Columns
      side={existing.length > 0 && (
        <Panel title="Already being discussed">
          <ul className="list">{existing.slice(0, 5).map((t) => <li key={t.id}><Link to={`/discussion/${t.id}`}>{t.title}</Link></li>)}</ul>
        </Panel>
      )}
    >
      <form className="stack" onSubmit={post} noValidate>
        <h1 className="h1">Start a discussion</h1>
        <Field error={missing.title}>
          <Field.Label>Title</Field.Label>
          <Field.Control><TextInput value={title} onChange={(e) => setTitle(e.target.value)} /></Field.Control>
          <Field.HelperText>No spoilers in the title</Field.HelperText>
          {missing.title && <Field.Error>Enter a title.</Field.Error>}
        </Field>
        <Field error={missing.film}>
          <Field.Label>Film</Field.Label>
          <Field.Control>
            <FilmCombobox value={film} onChange={setFilm} />
          </Field.Control>
          {missing.film && <Field.Error>Choose a film.</Field.Error>}
        </Field>
        <Field error={missing.body}>
          <Field.Label>Body</Field.Label>
          <Field.Control><Textarea rows={8} value={body} onChange={(e) => setBody(e.target.value)} /></Field.Control>
          {log?.note && <Field.HelperText>Copied from your private notes</Field.HelperText>}
          {missing.body && <Field.Error>Write something in the body.</Field.Error>}
        </Field>
        <div><Button type="submit" theme="primary" label="Post discussion" loading={busy} /></div>
      </form>
    </Columns>
  );
}
