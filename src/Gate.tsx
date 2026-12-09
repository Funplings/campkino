import { Button, Field, TextInput } from '@tangible/ui';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTitle } from './components';
import { forgetInviteCode, inviteCode, keepInviteCode } from './invite';
import { EMAIL, nameTaken } from './pages/Account';
import { StoreProvider } from './store';
import { NAME } from './name';
import { must, supabase, SUPABASE_KEY, SUPABASE_URL } from './supabase';

keepInviteCode();

// When sign-in fails, Supabase says why in the address.
const failure = new URLSearchParams(location.search.slice(1) + '&' + location.hash.replace(/^#\/?\??/, ''));
const badLink = failure.has('error');
const firstError = !badLink ? ''
  : /saving new user/i.test(failure.get('error_description') ?? '') ? 'This Google account has no invite. Use the email address that got the invite.'
  : failure.get('error_code') === 'otp_expired' ? 'That link does not work any more. Get a new one.'
  : 'You did not sign in. Try again.';

/** True when Google sign-in is on in Supabase (Authentication → Sign In / Providers). */
async function googleIsOn() {
  try {
    const answer = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    return answer.ok && (await answer.json()).external?.google === true;
  } catch {
    return false;
  }
}

/** Only members get past this. */
export function Gate({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const [session, setSession] = useState<Session | null>();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) cache.clear();
      if (badLink) history.replaceState(null, '', location.pathname);
    });
    return () => data.subscription.unsubscribe();
  }, [cache]);

  if (session === undefined) return null;
  if (!session) return <SignIn />;
  return (
    <StoreProvider
      key={session.user.id} userId={session.user.id} newcomer={<Welcome />}
      failed={(retry) => <Page title="The site is not available now"><div><Button label="Try again" onClick={retry} /></div></Page>}
    >
      {children}
    </StoreProvider>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title);
  return <main className="wrap main"><div className="stack form"><h1 className="h1">{title}</h1>{children}</div></main>;
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(firstError);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [google, setGoogle] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => { void googleIsOn().then(setGoogle); }, []);

  const withGoogle = async () => {
    setLeaving(true);
    const { error: failed } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
    if (failed) { setLeaving(false); setNotice('Google sign-in did not start. Try again.'); }
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const to = email.trim();
    if (!EMAIL.test(to)) { setError('Enter your email address.'); return; }
    setBusy(true);
    const invite = inviteCode();
    const { error: failed } = await supabase.auth.signInWithOtp({ email: to, options: { emailRedirectTo: location.origin, data: invite ? { invite } : undefined } });
    setBusy(false);
    if (!failed) setSentTo(to);
    else if (failed.status === 429) setError('Wait a few minutes, then try again.');
    else if (/saving new user/i.test(failed.message)) setError(invite ? 'This invite link is used or too old. Ask your friend for a new one.' : 'This address has no invite.');
    else setError('The link was not sent. Try again.');
  };

  if (sentTo) {
    return (
      <Page title="Check your email">
        <p>We sent a link to {sentTo}. Open it in this browser.</p>
        <div><Button variant="link" size="sm" label="Use a different address" onClick={() => setSentTo('')} /></div>
      </Page>
    );
  }
  return (
    <Page title={inviteCode() ? 'You have an invite' : 'Sign in'}>
      {inviteCode() && <p>Sign in to join {NAME}. Then choose your name.</p>}
      {notice && <p role="alert" className="notice">{notice}</p>}
      {google && <>
        <div><Button theme="primary" label="Continue with Google" loading={leaving} onClick={() => void withGoogle()} /></div>
        <p className="or" aria-hidden="true">or</p>
      </>}
      <form className="stack" onSubmit={send} noValidate>
        <Field error={!!error}>
          <Field.Label>Email address</Field.Label>
          <Field.Control><TextInput type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); setNotice(''); }} /></Field.Control>
          {error && <Field.Error>{error}</Field.Error>}
        </Field>
        <div><Button type="submit" theme="primary" variant={google ? 'outline' : undefined} label="Email me a link" loading={busy} /></div>
      </form>
    </Page>
  );
}

function Welcome() {
  const cache = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const join = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Enter a name.'); return; }
    setBusy(true);
    try {
      await must(supabase.rpc('join_site', { name: name.trim(), code: inviteCode() }));
      forgetInviteCode();
      await cache.refetchQueries();
    } catch (x) {
      const text = (x as { message?: string }).message ?? '';
      setError(nameTaken(x) ? 'Someone has this name. Choose another.'
        : /link does not work/.test(text) ? 'This invite link is used or too old. Ask your friend for a new one.'
        : /no invite/.test(text) ? 'You need an invite to join. Open the invite link from your friend, or ask for one.'
        : 'You did not join. Try again.');
      setBusy(false);
    }
  };

  return (
    <Page title="What should we call you?">
      <form className="stack" onSubmit={join} noValidate>
        <Field error={!!error}>
          <Field.Label>Name</Field.Label>
          <Field.Control><TextInput autoComplete="nickname" maxLength={40} value={name} onChange={(e) => { setName(e.target.value); setError(''); }} /></Field.Control>
          {error && <Field.Error>{error}</Field.Error>}
        </Field>
        <div className="row">
          <Button type="submit" theme="primary" label="Join" loading={busy} />
          <Button variant="ghost" label="Sign out" onClick={() => void supabase.auth.signOut({ scope: 'local' })} />
        </div>
      </form>
    </Page>
  );
}
