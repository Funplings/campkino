import { useRef, useState } from 'react';
import { useStore } from '../store';
import { posterUrl } from '../tmdb';

type Drag = { from: number; to: number; x: number; step: number; offset: number };

export function FavoritePosters({ films, onMove, onChoose }: {
  films: (string | null)[];
  onMove: (next: (string | null)[]) => void;
  onChoose: (slot: number) => void;
}) {
  const { film, filmName } = useStore();
  const [drag, setDrag] = useState<Drag | null>(null);
  const moved = useRef(false);

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= films.length) return;
    const next = [...films];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onMove(next);
  }

  function offset(i: number) {
    if (!drag) return 0;
    if (i === drag.from) return drag.offset;
    if (i > drag.from && i <= drag.to) return -drag.step;
    if (i < drag.from && i >= drag.to) return drag.step;
    return 0;
  }

  return (
    <div className="profile-posters">
      {films.map((id, i) => {
        const poster = id && film(id)?.poster;
        return (
          <button type="button" key={i} className="profile-film" data-filled={!!id}
            data-dragging={drag?.from === i}
            style={{ transform: `translateX(${offset(i)}px)` }}
            aria-label={id ? `Change favorite ${i + 1}, ${filmName(id)}` : `Add favorite ${i + 1}`}
            onPointerDown={e => {
              if (!e.isPrimary || e.button !== 0) return;
              moved.current = false;
              if (!id) return;
              const el = e.currentTarget;
              el.setPointerCapture(e.pointerId);
              const step = el.offsetWidth + parseFloat(getComputedStyle(el.parentElement!).columnGap);
              setDrag({ from: i, to: i, x: e.clientX, step, offset: 0 });
            }}
            onPointerMove={e => {
              if (!drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const dx = e.clientX - drag.x;
              if (!moved.current && Math.abs(dx) < 6) return;
              moved.current = true;
              const to = Math.max(0, Math.min(films.length - 1, i + Math.round(dx / drag.step)));
              setDrag({ ...drag, to, offset: Math.max(-i * drag.step, Math.min((films.length - 1 - i) * drag.step, dx)) });
            }}
            onPointerUp={e => {
              if (!drag || !e.isPrimary) return;
              move(drag.from, drag.to);
              setDrag(null);
            }}
            onLostPointerCapture={() => setDrag(null)}
            onClick={e => { if (!moved.current || !e.detail) onChoose(i); }}
            onKeyDown={e => {
              if (!id || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
              e.preventDefault();
              const to = i + (e.key === 'ArrowLeft' ? -1 : 1);
              move(i, to);
              e.currentTarget.parentElement?.querySelectorAll('button')[to]?.focus();
            }}>
            {poster ? <img draggable={false} src={posterUrl(poster, 342)} alt="" /> : id ? filmName(id) : <span aria-hidden="true">+</span>}
          </button>
        );
      })}
    </div>
  );
}
