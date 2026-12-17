import { Button, Rating } from '@tangible/ui';
import { useAct } from './components';
import { useStore } from './store';

type PickerProps = { value: number; onChange: (value: number) => void; busy?: boolean };

export function ScorePicker({ value, onChange, busy }: PickerProps) {
  return (
    <div className="score-picker stack-xs">
      <div className="title-row">
        <b>Your rating</b>
        <span aria-live="polite">{value ? `${value} / 10` : 'Not rated'}</span>
      </div>
      <Rating max={10} size="md" gap="0" theme="primary" value={value} aria-label="Your rating out of 10"
        onValueChange={onChange} disabled={busy} />
      <div className="title-row">
        <span className="light">Visible to members</span>
        {value > 0 && <Button type="button" variant="link" size="sm" label="Clear rating" disabled={busy} onClick={() => onChange(0)} />}
      </div>
    </div>
  );
}

export function FilmScore({ id }: { id: string }) {
  const { data, myRating, rateFilm } = useStore();
  const { busy, act } = useAct('Could not save your rating. Try again.');
  const ratings = data.ratings.filter(r => r.filmId === id);
  const counts = Array<number>(11).fill(0);
  let sum = 0;
  for (const { score } of ratings) {
    counts[score]++;
    sum += score;
  }
  const peak = Math.max(...counts);
  return (
    <>
      <section className="stack-sm">
        <h2>Score</h2>
        {ratings.length ? <>
          <div className="title-row">
            <span><strong>{(sum / ratings.length).toFixed(1)}</strong> / 10</span>
            <span className="light">{ratings.length} {ratings.length === 1 ? 'rating' : 'ratings'}</span>
          </div>
          <ol className="score-bars" aria-label="Rating distribution">
            {Array.from({ length: 10 }, (_, i) => 10 - i).map(n => (
              <li key={n}>
                <span>{n}<span className="tui-visually-hidden"> out of 10, </span></span>
                <div><div style={{ width: `${100 * counts[n] / peak}%` }} /></div>
                <span>{counts[n]}</span>
              </li>
            ))}
          </ol>
        </> : <p className="light">No ratings yet.</p>}
      </section>
      <section>
        <ScorePicker value={myRating(id) ?? 0} busy={busy} onChange={score => void act(() => rateFilm(id, score || null))} />
      </section>
    </>
  );
}
