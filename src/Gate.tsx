import { Button, Field, PasswordInput, TextInput } from '@tangible/ui';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTitle } from './components';
import { forgetInviteCode, inviteCode, keepInviteCode, linkCode } from './invite';
import { EMAIL, nameTaken } from './pages/Account';
import { StoreProvider } from './store';
import { NAME } from './name';
import { LOCAL_DB, must, supabase, SUPABASE_KEY, SUPABASE_URL } from './supabase';

// When sign-in fails, Supabase says why in the address.
const failure = new URLSearchParams(location.search.slice(1) + '&' + location.hash.replace(/^#\/?\??/, ''));
const badLink = failure.has('error');
const firstError = !badLink ? ''
  : /saving new user/i.test(failure.get('error_description') ?? '') ? 'New here? Open your invite link and verify your email first.'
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
  const { pathname } = useLocation();
  useEffect(() => {
    const code = linkCode(pathname);
    if (code) keepInviteCode(code);
  }, [pathname]);
  const [settingPassword, setSettingPassword] = useState(false);
  const [session, setSession] = useState<Session | null>();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setSettingPassword(true);
      if (!next) setSettingPassword(false);
      setSession(next);
      if (!next) cache.clear();
      if (badLink) history.replaceState(null, '', location.pathname);
    });
    return () => data.subscription.unsubscribe();
  }, [cache]);

  if (session === undefined) return null;
  if (!session) return <SignIn key={pathname} code={linkCode(pathname)} />;
  if (settingPassword) return <NewPassword onSaved={() => setSettingPassword(false)} />;
  return (
    <StoreProvider
      key={session.user.id} userId={session.user.id} newcomer={<Welcome onJoined={() => { cache.clear(); setSettingPassword(true); }} />}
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

function SignIn({ code }: { code?: string }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(code ? 'signup' : 'login');
  const { data: allowed, isError, refetch } = useQuery({
    queryKey: ['registration', code ?? null],
    queryFn: () => must(supabase.rpc('registration_allowed', { code: code ?? null })),
    retry: false,
  });
  const signup = mode === 'signup';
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
    if (next !== 'signup' && code) {
      navigate('/', { replace: true });
    }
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
    if (signup && !allowed) return;
    setError('');
    setBusy(true);
    try {
      if (signup) keepInviteCode(code);
      const credentials = { email: address, password };
      const result = forgot
        ? await supabase.auth.resetPasswordForEmail(address, { redirectTo: location.origin })
        : login
          ? await supabase.auth.signInWithPassword(credentials)
          : await supabase.auth.signInWithOtp({ email: address, options: { emailRedirectTo: location.origin, data: code ? { invite: code } : undefined } });
      const failed = result.error;
      if (!failed) {
        if (forgot || signup) {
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
      else if (/saving new user/i.test(failed.message)) setError('This invite is unavailable. Ask for a new link.');
      else setError('We couldn’t complete your request. Please try again.');
    } catch {
      setError('Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const back = <Button variant="link" theme="primary" label="Back to sign in" disabled={busy || leaving} focusableWhenDisabled onClick={() => switchMode('login')} />;
  if (sent) return (
    <Page title="Check your email" footer={back}>
      <p role="status">Look for a {forgot ? 'password reset' : 'sign-in'} link at <strong>{email.trim()}</strong>. Open it in this browser.</p>
    </Page>
  );
  if (signup && !allowed) return (
    <Page title={isError ? 'Couldn’t check your invite' : allowed === false ? 'Invite unavailable' : 'Checking your invite'} footer={back}>
      {isError && <Button label="Try again" onClick={() => void refetch()} />}
      {allowed === false && <p>Ask your friend for a new invite link. This one may have expired or already been used.</p>}
    </Page>
  );

  return (
    <Page title={titles[mode]} footer={!login ? back : allowed ?
      <Button variant="link" theme="primary" label="Create an account" disabled={busy || leaving} focusableWhenDisabled onClick={() => switchMode('signup')} />
      : allowed === false ? 'New to Camp Kino? Open your invite link to join.' : null}>
      {LOCAL_DB && login && <Button label="Sign in as test Guest" onClick={signInGuest} disabled={busy} focusableWhenDisabled />}
      {signup && <p className="light">We’ll email you a link to verify your address. Then you can choose a name and password.</p>}
      {forgot && <p className="light">Enter your email to set a new password. You can also use this to set your first password.</p>}
      <form className="auth-form" key={mode} onSubmit={submit} noValidate>
        <Field>
          <Field.Label>Email address</Field.Label>
          <Field.Control><TextInput type="email" name="email" autoComplete="username" aria-required="true" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} /></Field.Control>
        </Field>
        {login && <Field>
          <Field.Label>Password</Field.Label>
          <Field.Control><PasswordInput name="password" purpose="current" aria-required="true" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} /></Field.Control>
        </Field>}
        {login && <Button variant="link" theme="primary" size="sm" className="auth-forgot" label="Forgot password?" disabled={busy || leaving} focusableWhenDisabled onClick={() => switchMode('forgot')} />}
        {error && <p role="alert" className="notice">{error}</p>}
        <Button type="submit" theme="primary" label={forgot ? 'Send reset link' : signup ? 'Send verification link' : titles.login} loading={busy} disabled={leaving} />
      </form>
      {google && login && <>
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
      else {
        const confirmed = await supabase.rpc('confirm_member_password');
        if (confirmed.error) setError('Couldn’t finish setting your password. Please use a new password reset link.');
        else onSaved();
      }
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

function Welcome({ onJoined }: { onJoined: () => void }) {
  const [passwordSession, setPasswordSession] = useState(false);
  useEffect(() => {
    void supabase.auth.getClaims().then(({ data }) => {
      setPasswordSession(data?.claims.amr?.some(entry => typeof entry !== 'string' && entry.method === 'password') ?? false);
    });
  }, []);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (passwordSession) return (
    <Page title="Verify your email">
      <p>Sign out and choose “Forgot password?” to set a password for your account.</p>
      <Button label="Sign out" onClick={() => void supabase.auth.signOut({ scope: 'local' })} />
    </Page>
  );

  const join = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Enter a name.'); return; }
    setBusy(true);
    try {
      await must(supabase.rpc('join_site', { name: name.trim(), code: inviteCode() }));
      forgetInviteCode();
      onJoined();
    } catch (x) {
      const text = (x as { message?: string }).message ?? '';
      setError(nameTaken(x) ? 'Someone has this name. Choose another.'
        : /Sign in with the link/.test(text) ? 'Sign out and use Forgot password to verify your email.'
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
