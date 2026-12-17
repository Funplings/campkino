import { Avatar, Button, Dropdown, useToast } from '@tangible/ui';
import { useEffect, type ReactNode } from 'react';
import { NavLink, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { NotFound, SiteSearch } from './components';
import { NAME } from './name';
import { Invites, Joined, Profile } from './pages/Account';
import { Colors } from './pages/Colors';
import { StatsPage } from './pages/Stats';
import { FilmBoard } from './pages/FilmBoard';
import SiteShell from './patterns/films/SiteShell';
import { Films } from './pages/Films';
import { Home } from './pages/Home';
import { LogFilm } from './pages/LogFilm';
import { MemberPage } from './pages/Member';
import { NewThread } from './pages/NewThread';
import { OpenFilm } from './pages/OpenFilm';
import { Search } from './pages/Search';
import { Talk } from './pages/Talk';
import { ThreadPage } from './pages/Thread';
import { Watched } from './pages/Watched';
import { useStore } from './store';
import { supabase } from './supabase';

function AccountMenu({ trigger }: { trigger?: ReactNode }) {
  const { data, me, demo } = useStore();
  const { toast, dismiss } = useToast();
  const navigate = useNavigate();

  const restore = () => {
    const undo = demo!.reset();
    navigate('/');
    const id = toast({
      title: 'Sample data restored',
      actions: <Button size="sm" variant="outline" label="Undo" onClick={() => { undo(); dismiss(id); }} />,
    });
  };

  return (
    <Dropdown>
      <Dropdown.Trigger asChild>
        {trigger ?? (
          <Button variant="ghost" theme="secondary" aria-label={`Your account, ${me.name}`} rightIconName="system/chevron-down-small">
            <Avatar name={me.name} size="sm" decorative />
          </Button>
        )}
      </Dropdown.Trigger>
      <Dropdown.Content align="end">
        <Dropdown.Header>{me.name}</Dropdown.Header>
        <Dropdown.Item onSelect={() => navigate(`/member/${me.id}`)}>My page</Dropdown.Item>
        <Dropdown.Item onSelect={() => navigate('/profile')}>Edit profile</Dropdown.Item>
        {!demo && <Dropdown.Item onSelect={() => navigate('/invite')}>Invite friends</Dropdown.Item>}
        {me.owner && !demo && <Dropdown.Item onSelect={() => navigate('/stats')}>Stats</Dropdown.Item>}
        {me.owner && <Dropdown.Item onSelect={() => navigate('/dev/colors')}>Colors</Dropdown.Item>}
        <Dropdown.Separator />
        {demo ? (
          <>
            <Dropdown.Header>View the demo as</Dropdown.Header>
            {data.members.map((m) => (
              <Dropdown.Item key={m.id} onSelect={() => { demo.viewAs(m.id); navigate('/'); }}>{m.name}{m.id === me.id ? ' (now)' : ''}</Dropdown.Item>
            ))}
            <Dropdown.Separator />
            <Dropdown.Item onSelect={restore}>Restore sample data</Dropdown.Item>
          </>
        ) : (
          <Dropdown.Item onSelect={() => { navigate('/'); void supabase.auth.signOut({ scope: 'local' }); }}>Sign out</Dropdown.Item>
        )}
      </Dropdown.Content>
    </Dropdown>
  );
}

function Header() {
  return (
    <header className="header">
      <div className="wrap header__row">
        <NavLink to="/" className="brand">{NAME}</NavLink>
        <nav aria-label="Main" className="nav">
          <NavLink to="/" end>Discussions</NavLink>
          <NavLink to="/films">Films</NavLink>
          <NavLink to="/watched">Films watched</NavLink>
        </nav>
        <div className="header__search">
          <SiteSearch />
        </div>
        <div className="header__actions">
          <Button href="#/log" label="Log a film" theme="primary" leftIconName="system/plus" />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}

// TMDB's terms require its logo and this notice.
const TMDB_LOGO = 'https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg';

function Footer() {
  return (
    <footer className="wrap footer meta">
      <a href="https://www.themoviedb.org"><img src={TMDB_LOGO} alt="TMDB" width={92} height={12} /></a>
      This product uses the TMDB API but is not endorsed or certified by TMDB.
    </footer>
  );
}

export function App() {
  const { pathname } = useLocation();
  const { me } = useStore();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  if (useMatch('/films')) {
    return (
      <SiteShell key={me.id} account={trigger => <AccountMenu trigger={trigger} />}>
        <Films />
        <Footer />
      </SiteShell>
    );
  }

  return (
    <>
      <Header />
      {/* Keyed by member so that drafts and toggles never carry over when you switch. */}
      <main className="wrap main" key={me.id}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/log" element={<LogFilm />} />
          <Route path="/film/:id" element={<FilmBoard />} />
          <Route path="/film/:id/talk" element={<Talk />} />
          <Route path="/tmdb/:id" element={<OpenFilm />} />
          <Route path="/discussion/:id" element={<ThreadPage />} />
          <Route path="/new" element={<NewThread />} />
          <Route path="/watched" element={<Watched />} />
          <Route path="/member/:id" element={<MemberPage />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/invite" element={<Invites />} />
          <Route path="/join/:code" element={<Joined />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/dev/colors" element={<Colors />} />
          <Route path="/search" element={<Search />} />
          <Route path="*" element={<NotFound what="This page" />} />
        </Routes>
      </main>
      <Footer />
    </>
  );
}
