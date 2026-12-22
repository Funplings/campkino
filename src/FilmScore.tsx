import { Link } from 'react-router-dom';
import { useState, type PointerEvent } from 'react';
import { usePhone } from './usePhone';
import { Button, IconButton, Rating } from '@tangible/ui';
import { useAct } from './components';
import { useStore } from './store';

type PickerProps = { value: number; onChange: (value: number) => void; busy?: boolean; inline?: boolean };

function starAt(e: PointerEvent<HTMLDivElement>) {
  const { left, width } = e.currentTarget.getBoundingClientRect();
  return Math.max(1, Math.min(10, 1 + Math.floor(10 * (e.clientX - left) / width)));
}

export function ScorePicker({ value, onChange, busy, inline }: PickerProps) {
  // Preview the drag locally so the film page saves only the final rating.
  const [preview, setPreview] = useState<number>();
  const shown = preview ?? value;
  const phone = usePhone();
  return (
    <div className={inline ? "score-picker stack-xs" : "score-picker log-rating"}>
      <div className="title-row">
        {inline && <span>Your rating</span>}
        <span aria-live="polite">{shown ? `${shown} / 10` : 'Not rated'}</span>
      </div>
      <div className="score-stars"
        onPointerDown={e => {
          if (busy || !e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setPreview(starAt(e));
        }}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) setPreview(starAt(e));
        }}
        onPointerUp={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          setPreview(undefined);
          const next = starAt(e);
          if (!busy && next !== value) onChange(next);
        }}
        onLostPointerCapture={() => setPreview(undefined)}
      >
        <Rating max={10} size="md" gap="0" theme="primary" value={shown} aria-label="Your rating out of 10"
          onValueChange={onChange} disabled={busy} />
      </div>
      {!inline && value > 0 && (phone
        ? <IconButton type="button" icon="close" variant="ghost" label="Clear rating" showTooltip disabled={busy} onClick={() => onChange(0)} />
        : <Button type="button" variant="link" size="sm" label="Clear rating" disabled={busy} onClick={() => onChange(0)} />
      )}
    </div>
  );
}

export function FilmScore({ id }: { id: string }) {
  const { data, myRating, myLog, saveLog } = useStore();
  const { busy, act } = useAct('Your rating was not saved. Try again.');
  // Edit the viewing behind the displayed rating, even after an unrated rewatch.
  const viewing = data.logs.find(log => log.filmId === id && log.score != null) ?? myLog(id);
  const score = myRating(id);
  const ratings = data.ratings.filter(r => r.filmId === id);
  const counts = Array<number>(11).fill(0);
  let sum = 0;
  for (const { score } of ratings) {
    counts[score]++;
    sum += score;
  }
  const peak = Math.max(...counts);
  return (
    <section className="stack-sm">
      <h2>Score</h2>
      {ratings.length ? <>
        <div className="title-row">
          <span><strong>{(sum / ratings.length).toFixed(1)}</strong> / 10</span>
          <span className="light">{ratings.length} {ratings.length === 1 ? 'rating' : 'ratings'}</span>
        </div>
        <ol className="score-bars" aria-label="Rating distribution">
          {Array.from({ length: 10 }, (_, i) => i + 1).map(n => (
            <li key={n} title={`${n}/10, ${counts[n]} ${counts[n] === 1 ? 'rating' : 'ratings'}`}>
              <div aria-hidden="true"><div style={{ height: `${100 * counts[n] / peak}%` }} /></div>
              <span>{n}<span className="tui-visually-hidden"> out of 10, {counts[n]} ratings</span></span>
            </li>
          ))}
        </ol>
      </> : <p className="light">No ratings yet.</p>}
      {viewing ? (
        <ScorePicker inline value={score ?? 0} busy={busy}
          onChange={value => { if (value !== score) void act(async () => { await saveLog(viewing, value); }); }} />
      ) : (
        <p><Link to={`/log?film=${id}`}>Log this film</Link> to rate it.</p>
      )}
    </section>
  );
}
