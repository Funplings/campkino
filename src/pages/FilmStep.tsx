import { Button, Field } from '@tangible/ui';
import { useLocation, useNavigate } from 'react-router-dom';
import { FilmCombobox } from '../components';

export function FilmStep({ title, tmdbOnly }: { title: string; tmdbOnly?: boolean }) {
  const navigate = useNavigate();
  return (
    <section className="stack form">
      <h1 className="h1">{title}</h1>
      <Field>
        <Field.Label>Film</Field.Label>
        <Field.Control>
          <FilmCombobox tmdbOnly={tmdbOnly} onChange={choice => {
            if (choice) navigate(`?film=${encodeURIComponent(choice)}`, { state: { fromFilmSearch: true } });
          }} />
        </Field.Control>
      </Field>
    </section>
  );
}

export function FilmStepHeader({ title, busy }: { title: string; busy: boolean }) {
  const navigate = useNavigate();
  const { state, pathname } = useLocation();
  const back = () => {
    if (state?.fromFilmSearch) navigate(-1);
    else navigate(pathname, { replace: true });
  };
  return (
    <div className="title-row">
      <h1 className="h1">{title}</h1>
      <Button type="button" label="Back" leftIconName="arrow-left" variant="ghost" size="sm" disabled={busy} focusableWhenDisabled onClick={back} />
    </div>
  );
}
