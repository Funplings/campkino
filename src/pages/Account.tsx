import { Button, Field, Modal, Textarea, TextInput } from '@tangible/ui';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useUnsavedChanges } from '../useUnsavedChanges';
import { useAct, useDetails, useFilmOptions, useTitle } from '../components';
import { FavoritePosters } from './FavoritePosters';
import { useStore } from '../store';
import { forgetInviteCode } from '../invite';

export const EMAIL = /^\S+@\S+\.\S+$/;

/** The database refuses a second member with the same name. */
export const nameTaken = (e: unknown) => (e as { code?: string })?.code === '23505';

function FavoriteDialog({ current, onPick, onCancel }: {
  current: string | null; onPick: (id: string | null) => void; onCancel: () => void;
}) {
  const { filmName } = useStore();
  const open = useRef(true);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { options, choose, status } = useFilmOptions(query.trim());
  useEffect(() => () => { open.current = false; }, []);

  const select = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const chosen = await choose(id);
      if (open.current) onPick(chosen);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onCancel} size="sm" aria-labelledby="favorite-title">
      <Modal.Head><h2 id="favorite-title" className="modal-title">Choose film</h2></Modal.Head>
      <Modal.Body className="stack-sm">
        {current && <p>{filmName(current)}</p>}
        <TextInput type="search" className="favorite-search" aria-label="Search for a film" placeholder="Search for a film"
          value={query} onChange={e => { setQuery(e.target.value); setFailed(false); }} />
        {failed && <p role="alert">Could not add this film. Try again.</p>}
        {query.trim() && <div className="favorite-results" key={query}>
          {options.map(option => (
            // aria-disabled, not disabled: the pressed button keeps focus while the film is added
            <button type="button" key={option.id} aria-disabled={busy || undefined} onClick={() => void select(option.id)}>
              {option.label}
            </button>
          ))}
          {status && <p role="status">{status}</p>}
        </div>}
      </Modal.Body>
      <Modal.Foot>
        <Button type="button" variant="outline" label="Cancel" onClick={onCancel} />
        {current && <Button type="button" variant="ghost" label="Remove film" disabled={busy} focusableWhenDisabled onClick={() => onPick(null)} />}
      </Modal.Foot>
    </Modal>
  );
}

export function Profile() {
  const { me, saveProfile } = useStore();
  const navigate = useNavigate();
  const { busy, act } = useAct();
  const [bio, setBio] = useState(me.bio);
  const [favorites, setFavorites] = useState(() => Array.from({ length: 4 }, (_, i) => me.favorites?.[i] ?? null));
  const [slot, setSlot] = useState<number | null>(null);
  useDetails(favorites.filter(id => id !== null));
  useTitle('Edit profile');
  const dirty = bio !== me.bio || favorites.some((id, i) => id !== (me.favorites?.[i] ?? null));
  const { warning, markSaved } = useUnsavedChanges(dirty, 'Leaving now will discard your unsaved profile changes.');

  const save = (e: FormEvent) => {
    e.preventDefault();
    void act(async () => {
      await saveProfile(bio, favorites);
      markSaved();
      navigate(`/member/${me.id}`);
    });
  };

  return (
    <div className="profile-edit">
      <form className="stack form" onSubmit={save}>
        <h1 className="h1">Edit profile</h1>
        <Field>
          <Field.Label>About you</Field.Label>
          <Field.Control><Textarea rows={3} value={bio} maxLength={300} onChange={e => setBio(e.target.value)} /></Field.Control>
        </Field>
        <section className="stack-sm" aria-label="Favorite films">
          <h2>Favorite films</h2>
          <p className="light">Drag posters to reorder or use the left and right arrow keys.</p>
          <FavoritePosters films={favorites} onMove={setFavorites} onChoose={setSlot} />
        </section>
        <div className="row">
          <Button type="submit" theme="primary" label="Save" loading={busy} />
          <Button type="button" onClick={() => navigate(`/member/${me.id}`)} label="Cancel" variant="ghost" disabled={busy} focusableWhenDisabled />
        </div>
      </form>
      {warning}
      {slot !== null && <FavoriteDialog current={favorites[slot]} onCancel={() => setSlot(null)}
        onPick={id => {
          const next = [...favorites];
          const previous = id ? next.indexOf(id) : -1;
          if (previous >= 0) next[previous] = next[slot];
          next[slot] = id;
          setFavorites(next);
          setSlot(null);
        }} />}
    </div>
  );
}

/** A member opened an invite link. */
export function Joined() {
  useTitle('You are a member');
  useEffect(forgetInviteCode, []);
  return (
    <div className="stack form">
      <h1 className="h1">You are already a member</h1>
      <p>This invite link is for someone new. <Link to="/">Go to the home page</Link>.</p>
    </div>
  );
}
