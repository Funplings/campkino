import { Button, Field, Modal, Textarea, TextInput, useToast } from '@tangible/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useUnsavedChanges } from '../useUnsavedChanges';
import { focusFirstInvalid, useAct, useDetails, useFilmOptions, useFocusRescue, useTitle } from '../components';
import { FavoritePosters } from './FavoritePosters';
import { useStore } from '../store';
import { forgetInviteCode } from '../invite';
import { must, supabase } from '../supabase';

export const EMAIL = /^\S+@\S+\.\S+$/;

/** After a row's Remove: the Remove in the row that took its place, the one before it, else the heading. */
const afterRow = (list: RefObject<HTMLUListElement | null>, index: number, heading: RefObject<HTMLHeadingElement | null>) => () => {
  const removeIn = (row?: Element) => row?.querySelector('button:last-of-type');
  const rows = [...list.current?.children ?? []];
  return [removeIn(rows[index]), removeIn(rows[index - 1]), heading.current];
};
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
      toast({ stripe: true, theme: 'success', title: 'Link copied' });
    } catch {
      toast({ stripe: true, theme: 'danger', title: 'The link was not copied. Select it and copy it.' });
    }
  };
  const remove = (code: string) => act(async () => {
    await must(supabase.from('invite_links').delete().eq('code', code));
    await reload();
  });

  const rescue = useFocusRescue();
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef<HTMLUListElement>(null);

  return (
    <div className="stack form">
      <h1 className="h1" ref={heading}>Invite friends</h1>
      <section className="stack-sm">
        <p>Each link lets one person join. A link stops working after 30 days.</p>
        <p className="meta">{me.owner ? 'You can make as many links as you want.' : left === 1 ? 'You can make 1 more link.' : `You can make ${left} more links.`}</p>
        <div className="row">
          <Button theme="primary" label="Make a link" loading={busy} disabled={left < 1} focusableWhenDisabled onClick={() => void make(1)} />
          {me.owner && <Button variant="outline" theme="primary" label="Make 5 links" disabled={busy} focusableWhenDisabled onClick={() => void make(5)} />}
        </div>
      </section>

      {open.length > 0 && (
        <section className="stack-sm">
          <h2 className="h2">Open links</h2>
          <ul className="list" ref={rows}>
            {open.map((l, i) => (
              <li key={l.code} className="invite-link">
                <code className="invite-link__url">{inviteUrl(l.code)}</code>
                <span className="meta">Ends {day(l.expires_at)}</span>
                <span className="row">
                  <Button size="sm" variant="outline" label="Copy" onClick={() => void copy(l.code)} />
                  <Button size="sm" variant="link" theme="secondary" label="Remove" aria-label={`Remove the link that ends ${day(l.expires_at)}`}
                    onClick={() => { rescue(afterRow(rows, i, heading)); void remove(l.code); }} />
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
    if (!ok) return focusFirstInvalid(e.currentTarget as HTMLFormElement);
    void act(async () => {
      if (!invites.some((i) => i.email === clean)) await must(supabase.from('invites').insert({ email: clean }));
      await reload();
      setEmail('');
      setTried(false);
      toast({ stripe: true, theme: 'success', title: `${clean} can now sign in` });
    });
  };
  const remove = (who: string) => act(async () => { await must(supabase.from('invites').delete().eq('email', who)); await reload(); });

  const rescue = useFocusRescue();
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef<HTMLUListElement>(null);

  return (
    <section className="stack-sm">
      <h2 className="h2" ref={heading}>Invite by email</h2>
      <form className="stack-sm" onSubmit={add} noValidate>
        <Field error={tried && !ok}>
          <Field.Label>Email address</Field.Label>
          <Field.Control><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field.Control>
          {tried && !ok && <Field.Error>Enter an email address.</Field.Error>}
        </Field>
        <div><Button type="submit" variant="outline" theme="primary" label="Invite" loading={busy} /></div>
      </form>
      <ul className="list" ref={rows}>
        {invites.map((i, n) => (
          <li key={i.email} className="title-row">
            {i.email}
            {!i.owner && <Button variant="link" size="sm" theme="secondary" label="Remove" aria-label={`Remove ${i.email}`}
              onClick={() => { rescue(afterRow(rows, n, heading)); void remove(i.email); }} />}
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
        {invited.length > 0 && <span className="meta"> invited {invited.length}</span>}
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
