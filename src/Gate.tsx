import { Button, Field, PasswordInput, TextInput } from '@tangible/ui';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTitle } from './components';
import { forgetInviteCode, inviteCode, keepInviteCode } from './invite';
import { EMAIL, nameTaken } from './pages/Account';
import { StoreProvider } from './store';
import { NAME } from './name';
import { LOCAL_DB, must, supabase, SUPABASE_KEY, SUPABASE_URL } from './supabase';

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
  const [recovering, setRecovering] = useState(false);
  const [session, setSession] = useState<Session | null>();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (!next) setRecovering(false);
      setSession(next);
      if (!next) cache.clear();
      if (badLink) history.replaceState(null, '', location.pathname);
    });
    return () => data.subscription.unsubscribe();
  }, [cache]);

  if (session === undefined) return null;
  if (!session) return <SignIn />;
  if (recovering) return <NewPassword onSaved={() => setRecovering(false)} />;
  return (
    <StoreProvider
      key={session.user.id} userId={session.user.id} newcomer={<Welcome />}
      failed={(retry) => <Page title="The site is not available now"><div><Button label="Try again" onClick={retry} /></div></Page>}
    >
      {children}
    </StoreProvider>
  );
}

function Page({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  useTitle(title);
  // A new view (sign in → forgot password → sent) removes the link that was
  // pressed, so its heading takes focus. Not on first load.
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (shown.current !== null && shown.current !== title) heading.current?.focus();
    shown.current = title;
  }, [title]);
  return (
    <main className="auth-layout">
      <div className="auth-column stack">
        <div className="brand">{NAME}</div>
        <section className="auth-card stack">
          <h1 className="h1" ref={heading} tabIndex={-1}>{title}</h1>
          {children}
        </section>
        {footer && <div className="auth-footer">{footer}</div>}
      </div>
    </main>
  );
}

type Mode = 'login' | 'signup' | 'forgot';
const titles = { login: 'Sign in', signup: 'Create an account', forgot: 'Reset your password' };

function SignIn() {
  const [mode, setMode] = useState<Mode>(inviteCode() ? 'signup' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(firstError);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [google, setGoogle] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const login = mode === 'login';
  const forgot = mode === 'forgot';

  useEffect(() => { void googleIsOn().then(setGoogle); }, []);

  function switchMode(next: Mode) {
    setMode(next);
    setPassword('');
    setError('');
    setSent(false);
  }

  const signInGuest = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/local-guest', { method: 'POST' });
      if (!response.ok) throw new Error();
      const { token_hash } = await response.json();
      await must(supabase.auth.verifyOtp({ type: 'email', token_hash }));
    } catch {
      setError('Could not sign in as Guest. Check that local Supabase is running with sample data.');
    } finally {
      setBusy(false);
    }
  };

  const withGoogle = async () => {
    setLeaving(true);
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
    if (error) { setLeaving(false); setError('Google sign-in did not start. Try again.'); }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || leaving) return;
    const address = email.trim();
    if (!EMAIL.test(address)) { setError('Enter a valid email address.'); return; }
    if (login && !password) { setError('Enter your password.'); return; }
    if (mode === 'signup' && password.length < 8) { setError('Use at least 8 characters for your password.'); return; }
    setError('');
    setBusy(true);
    try {
      const invite = inviteCode();
      const credentials = { email: address, password };
      const result = forgot
        ? await supabase.auth.resetPasswordForEmail(address, { redirectTo: location.origin })
        : login
          ? await supabase.auth.signInWithPassword(credentials)
          : await supabase.auth.signUp({ ...credentials, options: { emailRedirectTo: location.origin, data: invite ? { invite } : undefined } });
      const failed = result.error;
      if (!failed) {
        if (forgot || (mode === 'signup' && !('session' in result.data && result.data.session))) {
          setPassword('');
          setSent(true);
        }
      } else if (failed.code === 'over_email_send_rate_limit' || (failed.status === 429 && /email rate limit/i.test(failed.message))) {
        setError('The email limit has been reached. No new email was sent. Check your inbox and spam folder for an earlier message, or try again in an hour.');
      } else if (failed.status === 429) {
        const wait = failed.message.match(/(\d+) seconds?\b/i);
        setError(wait ? `Too many requests. Try again in ${wait[0]}.` : 'Too many requests. Please try again later.');
      } else if (failed.code === 'email_not_confirmed') setError('Confirm your email address before signing in.');
      else if (failed.code === 'weak_password') setError(failed.message);
      else if (failed.code === 'invalid_credentials') setError('Incorrect email or password. If you previously signed in by email link, use “Forgot password?” to set a password.');
      else if (/saving new user/i.test(failed.message)) setError(invite ? 'This invite has expired or was used. Ask for a new one.' : 'Use your invited email address or open your invite link.');
      else setError('We couldn’t complete your request. Please try again.');
    } catch {
      setError('Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const back = <Button variant="link" theme="primary" label="Back to sign in" disabled={busy || leaving} focusableWhenDisabled onClick={() => switchMode('login')} />;
  if (sent) return (
    <Page title={forgot ? 'Check your email' : 'Finish signing up'} footer={back}>
      {forgot ? (
        <p role="status">If there’s an account for <strong>{email.trim()}</strong>, look for a password reset link in your inbox or spam folder. Open it in this browser.</p>
      ) : (
        <>
          <p role="status">If <strong>{email.trim()}</strong> is new to Camp Kino, look for a confirmation email and open the link in this browser.</p>
          <p>Already signed in with an email link? You have an account. Creating it again won’t set a password or send another confirmation.</p>
          <Button theme="primary" label="Set or reset password" onClick={() => switchMode('forgot')} />
        </>
      )}
    </Page>
  );

  return (
    <Page title={titles[mode]} footer={forgot ? back : <>
      {login ? 'New to Camp Kino? ' : 'Already have an account? '}
      <Button variant="link" theme="primary" label={login ? 'Create an account' : 'Sign in'} disabled={busy || leaving} focusableWhenDisabled
        onClick={() => switchMode(login ? 'signup' : 'login')} />
    </>}>
      {LOCAL_DB && login && <Button label="Sign in as test Guest" onClick={signInGuest} disabled={busy} focusableWhenDisabled />}
      {mode === 'signup' && <p className="light">{inviteCode() ? 'You’ve been invited to join Camp Kino.' : 'Camp Kino is invite-only. Use your invited email address or open your invite link.'}</p>}
      {forgot && <p className="light">Enter your email to set a new password. You can also use this to set your first password.</p>}
      <form className="auth-form" key={mode} onSubmit={submit} noValidate>
        <Field>
          <Field.Label>Email address</Field.Label>
          <Field.Control><TextInput type="email" name="email" autoComplete="username" aria-required="true" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} /></Field.Control>
        </Field>
        {!forgot && <Field>
          <Field.Label>Password</Field.Label>
          <Field.Control><PasswordInput name="password" purpose={login ? 'current' : 'new'} aria-required="true" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} /></Field.Control>
          {!login && <Field.HelperText>Use at least 8 characters.</Field.HelperText>}
        </Field>}
        {login && <Button variant="link" theme="primary" size="sm" className="auth-forgot" label="Forgot password?" disabled={busy || leaving} focusableWhenDisabled onClick={() => switchMode('forgot')} />}
        {error && <p role="alert" className="notice">{error}</p>}
        <Button type="submit" theme="primary" label={forgot ? 'Send reset link' : titles[mode]} loading={busy} disabled={leaving} />
      </form>
      {google && !forgot && <>
        <p className="or" aria-hidden="true">or</p>
        <Button variant="outline" label="Continue with Google" disabled={busy} focusableWhenDisabled loading={leaving} onClick={() => void withGoogle()} />
      </>}
    </Page>
  );
}

function NewPassword({ onSaved }: { onSaved: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) { setError('Use at least 8 characters.'); return; }
    setBusy(true);
    try {
      const result = await supabase.auth.updateUser({ password });
      if (result.error) setError(result.error.message);
      else onSaved();
    } catch {
      setError('Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page title="Set a new password" footer={<Button variant="link" theme="primary" label="Sign out" onClick={() => void supabase.auth.signOut({ scope: 'local' })} />}>
      <form className="auth-form" onSubmit={save}>
        <Field>
          <Field.Label>New password</Field.Label>
          <Field.Control><PasswordInput name="password" purpose="new" aria-required="true" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} /></Field.Control>
          <Field.HelperText>Use at least 8 characters.</Field.HelperText>
        </Field>
        {error && <p role="alert" className="notice">{error}</p>}
        <Button type="submit" theme="primary" label="Save password" loading={busy} />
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
