import { Button, Checkbox, DatePicker, Field, Textarea } from '@tangible/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { lengthError } from '../textLimits';
import { useUnsavedChanges } from '../useUnsavedChanges';
import { NotFound, Poster, TagsInput, useAct, useDetails, useTitle } from '../components';
import { FilmStep, FilmStepHeader } from './FilmStep';
import { ScorePicker } from '../FilmScore';
import { cleanTags, isoDay, toDate, today, useStore } from '../store';
import type { Film, Log } from '../types';

export function LogFilm() {
  const [params] = useSearchParams();
  const { data, film } = useStore();
  const editId = params.get('edit');
  const editing = data.logs.find(log => log.id === editId);
  const id = editing?.filmId ?? params.get('film');
  const selected = id ? film(id) : undefined;
  useTitle(editing ? 'Edit film log' : 'Log a film');
  useEffect(() => { window.scrollTo(0, 0); }, [id]);

  if (editId && !editing) return <NotFound what="This log" />;
  if (selected) {
    // A different film or viewing always gets a fresh form.
    return <LogForm key={editing ? `edit:${editing.id}` : selected.id} film={selected} editing={editing} />;
  }

  return <FilmStep title="Log a film" tmdbOnly />;
}

function LogForm({ film, editing }: { film: Film; editing?: Log }) {
  const { saveLog } = useStore();
  const navigate = useNavigate();
  const { busy, act } = useAct();
  useDetails([film.id]);

  const [initialDate] = useState(() => editing ? editing.date : today());
  const [date, setDate] = useState(initialDate);
  const [note, setNote] = useState(editing?.note ?? '');
  const [tags, setTags] = useState(editing?.tags ?? []);
  const [tagText, setTagText] = useState('');
  const [rating, setRating] = useState<number>();
  const dirty = date !== initialDate || note !== (editing?.note ?? '') || !!tagText.trim()
    || (rating !== undefined && rating !== (editing?.score ?? 0))
    || tags.length !== (editing?.tags.length ?? 0) || tags.some((tag, i) => tag !== editing?.tags[i]);
  const { warning, markSaved } = useUnsavedChanges(dirty, 'Leaving now will discard your unsaved film log changes.');
  const noteError = lengthError(note, 'note');
  const validFilm = !!film.tmdbId || !!editing;

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (busy || noteError || !validFilm) return;
    void act(async () => {
      const viewingId = await saveLog(
        { id: editing?.id, filmId: film.id, date, note: note.trim(), tags: cleanTags([...tags, tagText]) },
        rating === undefined && editing ? undefined : rating || null,
      );
      markSaved();
      navigate(editing ? `/film/${film.id}?logs=1` : `/film/${film.id}/talk`, {
        replace: true, state: editing ? undefined : { viewingId },
      });
    });
  };

  return (
    <form className="stack form" onSubmit={save} noValidate>
      {warning}
      <FilmStepHeader title={editing ? 'Edit film log' : 'Log a film'} busy={busy} />

      <div className="log-details">
        {film.poster ? <Poster film={film} /> : <div className="poster" aria-hidden="true" />}
        <div className="stack">
          <div className="stack-xs">
            <h2 className="log-title">{film.title} <span className="light">{film.year}</span></h2>
            {film.director && <p className="light">Directed by {film.director}</p>}
          </div>
          <Checkbox label="Date unknown" checked={date === null} disabled={busy}
            onCheckedChange={unknown => setDate(unknown ? null : initialDate ?? today())} />
          {date && <Field>
            <Field.Label>Date seen</Field.Label>
            <Field.Control><DatePicker value={toDate(date)} max={new Date()} onChange={(d) => setDate(isoDay(d.getTime()))} /></Field.Control>
          </Field>}
        </div>
        <div className="stack log-fields">
          <Field error={!!noteError}>
            <Field.Label>Notes</Field.Label>
            <Field.Control><Textarea readOnly={busy} rows={5} value={note} onChange={(e) => setNote(e.target.value)} /></Field.Control>
            {noteError && <Field.Error>{noteError}</Field.Error>}
          </Field>

          <Field>
            <Field.Label>Tags</Field.Label>
            <Field.Control><TagsInput tags={tags} onTags={setTags} text={tagText} onText={setTagText} /></Field.Control>
          </Field>

          <div className="stack-xs">
            <ScorePicker value={rating ?? editing?.score ?? 0} onChange={setRating} busy={busy} />
            <p className="light">Only your most recent rated viewing counts toward the film’s average.</p>
          </div>

          {!validFilm && <p className="notice">Go back and choose a film from TMDB.</p>}
          <div><Button className="log-save" type="submit" theme="primary" label="Save" disabled={!validFilm} loading={busy} /></div>
        </div>
      </div>
    </form>
  );
}
