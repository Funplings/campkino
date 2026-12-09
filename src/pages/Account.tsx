import { Button, Field, Textarea, TextInput, useToast } from '@tangible/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAct, useTitle } from '../components';
import { useStore } from '../store';
import { forgetInviteCode } from '../invite';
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

type InviteLink = { code: string; created_at: string; expires_at: string; used_by: string | null; used_at: string | null };
type MemberRow = { id: string; name: string; invited_by: string | null; invite_limit: number; owner: boolean; joined_at: string };

/** The address that a friend opens. */
export const inviteUrl = (code: string) => `${location.origin}/#/join/${code}`;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function Invites() {
  const { me } = useStore();
  const { toast } = useToast();
  const cache = useQueryClient();
  const { busy, act } = useAct();
  useTitle('Invite friends');

  const links = useQuery({
    queryKey: ['invite-links'],
    queryFn: () => must(supabase.from('invite_links').select('code, created_at, expires_at, used_by, used_at').order('created_at', { ascending: false })),
  });
  const people = useQuery({
    queryKey: ['invite-tree'],
    queryFn: () => must(supabase.from('members').select('id, name, invited_by, invite_limit, owner, joined_at').order('joined_at')),
  });
  const all = (links.data ?? []) as InviteLink[];
  const members = (people.data ?? []) as MemberRow[];
  const name = (id: string | null) => members.find((m) => m.id === id)?.name ?? 'someone who left';
  const now = Date.now();
  const open = all.filter((l) => !l.used_at && Date.parse(l.expires_at) > now);
  const used = all.filter((l) => l.used_at);
  const limit = members.find((m) => m.id === me.id)?.invite_limit ?? 0;
  const left = me.owner ? Infinity : Math.max(0, limit - open.length - used.length);

  const reload = () => cache.invalidateQueries({ queryKey: ['invite-links'] });
  const make = (howMany: number) => act(async () => {
    await must(supabase.rpc('make_invite_links', { how_many: howMany }));
    await reload();
  });
  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(inviteUrl(code));
      toast({ theme: 'success', title: 'Link copied' });
    } catch {
      toast({ theme: 'danger', title: 'The link was not copied. Select it and copy it.' });
    }
  };
  const remove = (code: string) => act(async () => {
    await must(supabase.from('invite_links').delete().eq('code', code));
    await reload();
  });

  return (
    <div className="stack form">
      <h1 className="h1">Invite friends</h1>
      <section className="stack-sm">
        <p>Each link lets one person join. A link stops working after 30 days.</p>
        <p className="meta">{me.owner ? 'You can make as many links as you want.' : left === 1 ? 'You can make 1 more link.' : `You can make ${left} more links.`}</p>
        <div className="row">
          <Button theme="primary" label="Make a link" loading={busy} disabled={left < 1} onClick={() => void make(1)} />
          {me.owner && <Button variant="outline" theme="primary" label="Make 5 links" disabled={busy} onClick={() => void make(5)} />}
        </div>
      </section>

      {open.length > 0 && (
        <section className="stack-sm">
          <h2 className="h2">Open links</h2>
          <ul className="list">
            {open.map((l) => (
              <li key={l.code} className="invite-link">
                <code className="invite-link__url">{inviteUrl(l.code)}</code>
                <span className="meta">Ends {day(l.expires_at)}</span>
                <span className="row">
                  <Button size="sm" variant="outline" label="Copy" onClick={() => void copy(l.code)} />
                  <Button size="sm" variant="link" theme="secondary" label="Remove" aria-label={`Remove the link that ends ${day(l.expires_at)}`} onClick={() => void remove(l.code)} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {used.length > 0 && (
        <section className="stack-sm">
          <h2 className="h2">Used links</h2>
          <ul className="list">
            {used.map((l) => <li key={l.code}>{l.used_by ? <Link to={`/member/${l.used_by}`}>{name(l.used_by)}</Link> : 'Someone who left'} <span className="meta">joined on {day(l.used_at!)}</span></li>)}
          </ul>
        </section>
      )}

      {me.owner && <EmailInvites />}
      {me.owner && members.length > 0 && <InviteTree members={members} />}
    </div>
  );
}

/** Owners can still let a person in by their email address. */
function EmailInvites() {
  const { toast } = useToast();
  const cache = useQueryClient();
  const { busy, act } = useAct();
  const [email, setEmail] = useState('');
  const [tried, setTried] = useState(false);
  const { data: invites = [] } = useQuery({
    queryKey: ['invites'],
    queryFn: () => must(supabase.from('invites').select('email, owner').order('created_at')),
  });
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
    <section className="stack-sm">
      <h2 className="h2">Invite by email</h2>
      <form className="stack-sm" onSubmit={add} noValidate>
        <Field error={tried && !ok}>
          <Field.Label>Email address</Field.Label>
          <Field.Control><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field.Control>
          {tried && !ok && <Field.Error>Enter an email address.</Field.Error>}
        </Field>
        <div><Button type="submit" variant="outline" theme="primary" label="Invite" loading={busy} /></div>
      </form>
      <ul className="list">
        {invites.map((i) => (
          <li key={i.email} className="title-row">
            {i.email}
            {!i.owner && <Button variant="link" size="sm" theme="secondary" label="Remove" aria-label={`Remove ${i.email}`} onClick={() => void remove(i.email)} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Who invited whom. Only owners see this page section. */
function InviteTree({ members }: { members: MemberRow[] }) {
  const known = new Set(members.map((m) => m.id));
  const roots = members.filter((m) => !m.invited_by || !known.has(m.invited_by));
  const branch = (m: MemberRow): ReactNode => {
    const invited = members.filter((x) => x.invited_by === m.id);
    return (
      <li key={m.id}>
        <Link to={`/member/${m.id}`}>{m.name}</Link>
        {invited.length > 0 && <span className="meta"> · invited {invited.length}</span>}
        {invited.length > 0 && <ul className="tree">{invited.map(branch)}</ul>}
      </li>
    );
  };
  return (
    <section className="stack-sm">
      <h2 className="h2">Who invited whom</h2>
      <p className="meta">{members.length} {members.length === 1 ? 'member' : 'members'}</p>
      <ul className="tree tree--top">{roots.map(branch)}</ul>
    </section>
  );
}
