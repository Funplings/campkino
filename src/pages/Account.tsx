import { Button, Field, Textarea, TextInput, useToast } from '@tangible/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { NotFound, useAct, useTitle } from '../components';
import { useStore } from '../store';
import { must, supabase } from '../supabase';

export const EMAIL = /^\S+@\S+\.\S+$/;
/** The database refuses a second member with the same name. */
export const nameTaken = (e: unknown) => (e as { code?: string })?.code === '23505';

export function Profile() {
  const { me, saveProfile } = useStore();
  const navigate = useNavigate();
  const { busy, act } = useAct();
  const [name, setName] = useState(me.name);
  const [bio, setBio] = useState(me.bio);
  const [error, setError] = useState('');
  useTitle('Edit profile');

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Enter a name.'); return; }
    void act(async () => {
      try { await saveProfile(name, bio); } catch (x) {
        if (!nameTaken(x)) throw x;
        setError('Someone has this name. Choose another.');
        return;
      }
      navigate(`/member/${me.id}`);
    });
  };

  return (
    <form className="stack form" onSubmit={save} noValidate>
      <h1 className="h1">Edit profile</h1>
      <Field error={!!error}>
        <Field.Label>Name</Field.Label>
        <Field.Control><TextInput value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setError(''); }} /></Field.Control>
        {error && <Field.Error>{error}</Field.Error>}
      </Field>
      <Field>
        <Field.Label>About you</Field.Label>
        <Field.Control><Textarea rows={3} value={bio} maxLength={300} onChange={(e) => setBio(e.target.value)} /></Field.Control>
      </Field>
      <div><Button type="submit" theme="primary" label="Save" loading={busy} /></div>
    </form>
  );
}

export function Invites() {
  const { me } = useStore();
  const { toast } = useToast();
  const cache = useQueryClient();
  const { busy, act } = useAct();
  const [email, setEmail] = useState('');
  const [tried, setTried] = useState(false);
  const { data: invites = [] } = useQuery({
    queryKey: ['invites'], enabled: me.owner,
    queryFn: () => must(supabase.from('invites').select('email, owner').order('created_at')),
  });
  useTitle('Invite friends');
  if (!me.owner) return <NotFound what="This page" />;

  const clean = email.trim().toLowerCase();
  const ok = EMAIL.test(clean);
  const reload = () => cache.invalidateQueries({ queryKey: ['invites'] });

  const add = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!ok) return;
    void act(async () => {
      if (!invites.some((i) => i.email === clean)) await must(supabase.from('invites').insert({ email: clean }));
      await reload();
      setEmail('');
      setTried(false);
      toast({ theme: 'success', title: `${clean} can now sign in` });
    });
  };
  const remove = (who: string) => act(async () => { await must(supabase.from('invites').delete().eq('email', who)); await reload(); });

  return (
    <div className="stack form">
      <h1 className="h1">Invite friends</h1>
      <form className="stack-sm" onSubmit={add} noValidate>
        <Field error={tried && !ok}>
          <Field.Label>Email address</Field.Label>
          <Field.Control><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field.Control>
          {tried && !ok && <Field.Error>Enter an email address.</Field.Error>}
        </Field>
        <div><Button type="submit" theme="primary" label="Invite" loading={busy} /></div>
      </form>
      <ul className="list">
        {invites.map((i) => (
          <li key={i.email} className="title-row">
            {i.email}
            {!i.owner && <Button variant="link" size="sm" theme="secondary" label="Remove" aria-label={`Remove ${i.email}`} onClick={() => void remove(i.email)} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
