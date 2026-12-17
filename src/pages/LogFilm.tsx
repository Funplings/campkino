import { Button, DatePicker, Field, Textarea, TextInput } from '@tangible/ui';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FilmCombobox, TagsInput, useAct, useTitle } from '../components';
import { ScorePicker } from '../FilmScore';
import { cleanTags, isoDay, toDate, today, useStore } from '../store';

export function LogFilm() {
  const [params] = useSearchParams();
  // Remount when the link changes, so that the form starts from the right film.
  return <LogForm key={params.toString()} editId={params.get('edit')} filmId={params.get('film') ?? undefined} />;
}

function LogForm({ editId, filmId }: { editId: string | null; filmId?: string }) {
  const { data, saveLog, addFilm } = useStore();
  const navigate = useNavigate();
  const { busy, act } = useAct();
  const editing = data.logs.find((l) => l.id === editId);
  const startFilm = editing?.filmId ?? filmId;

  const [film, setFilm] = useState(startFilm);
  const [date, setDate] = useState(editing?.date ?? today());
  const [note, setNote] = useState(editing?.note ?? '');
  const [tags, setTags] = useState(editing?.tags ?? []);
  const [tagText, setTagText] = useState('');
  const [rating, setRating] = useState<number>();
  const [custom, setCustom] = useState(false);
  const [title, setTitle] = useState('');
  const [year, setYear] = useState('');
  const [tried, setTried] = useState(false);
  useTitle(editing ? 'Edit film log' : 'Log a film');

  const sameFilm = !custom && editing?.filmId === film;
  const viewingScore = rating ?? (sameFilm ? editing?.score : undefined) ?? 0;
  const yearOk = /^(18|19|20)\d\d$/.test(year.trim());

  const save = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (custom ? !title.trim() || !yearOk : !film) return;
    void act(async () => {
      const id = custom ? await addFilm(title, Number(year)) : film!;
      await saveLog({ id: editing?.id, filmId: id, date, note, tags: cleanTags([...tags, tagText]) }, rating === undefined && sameFilm ? undefined : viewingScore || null);
      navigate(editing ? `/film/${id}` : `/film/${id}/talk`);
    });
  };

  return (
    <form className="stack form" onSubmit={save} noValidate>
      <h1 className="h1">{editing ? 'Edit film log' : 'Log a film'}</h1>

      {custom ? (
        <div className="row">
          <Field className="grow" error={tried && !title.trim()}>
            <Field.Label>Film title</Field.Label>
            <Field.Control><TextInput value={title} onChange={(e) => setTitle(e.target.value)} /></Field.Control>
            {tried && !title.trim() && <Field.Error>Enter the title.</Field.Error>}
          </Field>
          <Field error={tried && !yearOk}>
            <Field.Label>Year</Field.Label>
            <Field.Control><TextInput inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} /></Field.Control>
            {tried && !yearOk && <Field.Error>Enter a four-digit year.</Field.Error>}
          </Field>
        </div>
      ) : (
        <Field error={tried && !film}>
          <Field.Label>Film</Field.Label>
          <Field.Control><FilmCombobox value={film} onChange={(id) => { setFilm(id); setRating(undefined); }} /></Field.Control>
          {tried && !film && <Field.Error>Choose a film.</Field.Error>}
        </Field>
      )}
      <div><Button variant="link" size="sm" label={custom ? 'Choose from the list' : 'Film not listed?'} onClick={() => { setRating(undefined); setCustom(!custom); setTried(false); }} /></div>

      <Field>
        <Field.Label>Date seen</Field.Label>
        <Field.Control><DatePicker value={toDate(date)} max={new Date()} onChange={(d) => setDate(isoDay(d.getTime()))} /></Field.Control>
      </Field>

      <div className="stack-xs">
        <ScorePicker value={viewingScore} onChange={setRating} busy={busy} />
        <p className="light">Only your most recent rated viewing counts toward the film’s average.</p>
      </div>

      <Field>
        <Field.Label>Notes</Field.Label>
        <Field.Control><Textarea rows={6} value={note} onChange={(e) => setNote(e.target.value)} /></Field.Control>
        <Field.HelperText>Only you can see your notes and tags.</Field.HelperText>
      </Field>

      <Field>
        <Field.Label>Tags</Field.Label>
        <Field.Control><TagsInput tags={tags} onTags={setTags} text={tagText} onText={setTagText} /></Field.Control>
        <Field.HelperText>Put a comma between tags</Field.HelperText>
      </Field>

      <div><Button type="submit" theme="primary" label="Save" loading={busy} /></div>
    </form>
  );
}
