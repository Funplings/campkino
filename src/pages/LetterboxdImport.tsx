import { Button, useToast } from '@tangible/ui';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useAct } from '../components';
import { futureViewings, letterboxdFile, matchEntries, type Candidate, type FileKind } from '../csv';
import { today, useStore } from '../store';
import { must, supabase } from '../supabase';
import { filmService } from '../tmdb';

type Preview = Awaited<ReturnType<typeof matchEntries>> & { kind: FileKind; total: number; skipped: string[] };
type Batch = { id: string; file_kind: FileKind; row_count: number; added_count: number; created_at: string; undone_at: string | null };

export function LetterboxdImport() {
  const { data, me, importLogs, undoImport } = useStore();
  const { busy, act } = useAct('Couldn’t finish the import. Check your import history before retrying.');
  const { toast } = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview>();
  const [selected, setSelected] = useState<Record<number, number>>({});
  const [progress, setProgress] = useState('');
  const [confirm, setConfirm] = useState<string>();
  const history = useQuery({
    queryKey: ['imports', me.id], enabled: !!undoImport,
    queryFn: async () => await must(supabase.from('imports')
      .select('id,file_kind,row_count,added_count,created_at,undone_at')
      .order('created_at', { ascending: false })) as Batch[],
  });

  const prepare = (f: File) => act(async () => {
    setSelected({});
    setConfirm(undefined);
    const parsed = letterboxdFile(f.name, await f.text());
    if (!parsed || !parsed.entries.length) {
      toast({ stripe: true, theme: 'danger', title: 'No valid films found', description: 'Choose diary.csv, watched.csv or reviews.csv from your Letterboxd export.' });
      return;
    }
    const known = new Map<string, Candidate>();
    const films = new Map(data.films.map(f => [f.id, f]));
    for (const log of data.logs) {
      const f = films.get(log.filmId);
      if (log.letterboxdUri && f?.tmdbId) known.set(log.letterboxdUri, { tmdb_id: f.tmdbId, year: f.year, title: f.title });
    }
    try {
      const matches = await matchEntries(parsed.entries, known,
        importMatches => filmService<Candidate[][]>({ importMatches }),
        (done, total) => setProgress(`Checking TMDB for ${done} of ${total} films…`));
      setPreview({ ...matches, kind: parsed.kind, total: parsed.total, skipped: parsed.skipped });
    } finally { setProgress(''); }
  });
  const chosen = preview?.pending.flatMap(({ entry }, i) => selected[i] ? [{ ...entry, tmdb_id: selected[i] }] : []) ?? [];
  const matched = preview ? [...preview.ready, ...chosen] : [];
  const count = matched.length;
  const future = futureViewings(matched, today());
  const save = () => act(async () => {
    if (!preview) return;
    const added = await importLogs(matched, preview.kind, preview.total);
    setPreview(undefined);
    toast({ stripe: true, theme: 'success', title: `${added} new ${added === 1 ? 'viewing' : 'viewings'}`,
      description: `${count - added} already logged. ${preview.total - count} skipped.` });
  });

  return (
    <section className="watched-import stack-sm" aria-label="Letterboxd imports">
      {!preview && <div><Button variant="outline" leftIconName="upload" label="Import from Letterboxd"
        loading={busy && !confirm} disabled={busy} onClick={() => file.current?.click()} /></div>}
      <input ref={file} type="file" accept=".csv,text/csv" hidden aria-label="Letterboxd CSV file"
        onChange={e => { const f = e.target.files?.[0]; if (f) void prepare(f); e.target.value = ''; }} />
      {progress && <p role="status">{progress}</p>}
      {preview && <>
        <h2 className="h2">Review {preview.kind}.csv</h2>
        <p role="status">{count} of {preview.total} rows matched. Unmatched rows and duplicates will be skipped.</p>
        {preview.kind === 'watched' && <p>These films will be marked as watched with the viewing date unknown.</p>}
        {!!(preview.unmatched.length + preview.skipped.length) && <details>
          <summary>Skipped rows ({preview.unmatched.length + preview.skipped.length})</summary>
          {preview.unmatched.map((e, i) => <p key={i}>{e.title} ({e.year}) — No exact TMDB match</p>)}
          {preview.skipped.map((name, i) => <p key={i}>{name} — Invalid CSV values</p>)}
        </details>}
        {preview.pending.map(({ entry, choices }, i) => (
          <fieldset className="stack-xs" key={i} disabled={busy}>
            <legend>{entry.title} ({entry.year})</legend>
            {entry.letterboxd_uri && /^https:\/\/(?:boxd\.it|(?:www\.)?letterboxd\.com)\//i.test(entry.letterboxd_uri) &&
              <a href={entry.letterboxd_uri} target="_blank" rel="noreferrer">Check Letterboxd entry</a>}
            {choices.map(c => <div key={c.tmdb_id} className="row">
              <label><input type="radio" name={String(i)} checked={selected[i] === c.tmdb_id}
                onChange={() => setSelected({ ...selected, [i]: c.tmdb_id })} /> {c.title} (TMDB {c.tmdb_id})</label>
              <a href={`https://www.themoviedb.org/movie/${c.tmdb_id}`} target="_blank" rel="noreferrer">View film</a>
            </div>)}
            <label><input type="radio" name={String(i)} checked={!selected[i]}
              onChange={() => setSelected({ ...selected, [i]: 0 })} /> Skip this row</label>
          </fieldset>
        ))}
        {future.length > 0 && <div className="stack-xs" role="alert">
          <strong>{future.length === 1 ? 'One viewing is dated in the future' : `${future.length} viewings are dated in the future`}</strong>
          {future.map((entry, i) => <p key={i}>{entry.title} ({entry.year}) watched on {entry.date}</p>)}
          <p>Importing keeps these dates. To correct them, cancel and edit the CSV first.</p>
        </div>}
        <div className="row">
          <Button theme="primary" label="Import matched rows" loading={busy} disabled={!count} onClick={() => void save()} />
          <Button variant="ghost" label="Cancel" disabled={busy} onClick={() => setPreview(undefined)} />
        </div>
      </>}
      {history.isError && <p role="alert">Couldn’t load import history.</p>}
      {undoImport && !!history.data?.length && !preview && <details>
        <summary>Import history</summary>
        {history.data.map(b => <div key={b.id} className="stack-xs">
          <p>{b.file_kind}.csv — {new Date(b.created_at).toLocaleString()}</p>
          <p className="meta">{b.added_count} added from {b.row_count} rows{b.undone_at ? ' (undone)' : ''}</p>
          {!b.undone_at && b.added_count > 0 && (confirm === b.id ? <>
            <p>Remove these imported viewings, including their notes, ratings and later edits? This cannot be undone.</p>
            <div className="row">
              <Button label="Remove imported viewings" loading={busy} onClick={() => void act(async () => {
                const n = await undoImport(b.id);
                setConfirm(undefined);
                toast({ stripe: true, theme: 'success', title: `Removed ${n} imported viewings` });
              })} />
              <Button label="Cancel" variant="ghost" disabled={busy} onClick={() => setConfirm(undefined)} />
            </div>
          </> : <div><Button label="Undo import" size="sm" variant="outline" disabled={busy} onClick={() => setConfirm(b.id)} /></div>)}
        </div>)}
      </details>}
    </section>
  );
}
