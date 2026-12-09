import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { NotFound, useTitle } from '../components';
import { useStore } from '../store';

/** Opens the board for a TMDB film. Adds the film to our list first, if it is new. */
export function OpenFilm() {
  const { id = '' } = useParams();
  const { addTmdbFilm } = useStore();
  const navigate = useNavigate();
  const [missing, setMissing] = useState(false);
  useTitle('Film');

  useEffect(() => {
    let left = false;
    setMissing(false);
    addTmdbFilm(Number(id))
      .then((film) => { if (!left) navigate(`/film/${film}`, { replace: true }); })
      .catch(() => { if (!left) setMissing(true); });
    return () => { left = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return missing ? <NotFound what="This film" /> : <p role="status">Opening…</p>;
}
