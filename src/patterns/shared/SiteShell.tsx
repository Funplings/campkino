import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Avatar, Button, CommandPalette, Icon, IconButton, SearchInput } from '@tangible/ui';
import { Link, matchPath, useLocation, useNavigate } from 'react-router-dom';
import { NAME } from '../../name';
import { useStore } from '../../store';
import { useActivity } from '../../useActivity';
import { usePhone } from '../../usePhone';
import logo from '../../assets/camp-kino.png';
import './SiteShell.css';

const sections = [
  { href: '#/', routes: ['/', '/search', '/discussion/:id', '/new'], label: 'Home', icon: 'home', iconCurrent: 'home-solid' },
  { href: '#/films', routes: ['/films', '/film/:id/*', '/tmdb/:id'], label: 'Films', icon: 'film', iconCurrent: 'film-solid' },
  { href: '#/watched', routes: ['/watched', '/log'], label: 'Watched', icon: 'checklist', iconCurrent: 'checklist' },
  { href: '#/activity', routes: ['/activity'], label: 'Activity', icon: 'bell', iconCurrent: 'bell-solid' },
] as const;

type Props = { account: (trigger: ReactNode) => ReactNode; children: ReactNode };

export default function SiteShell({ account, children }: Props) {
  const { me } = useStore();
  const { unread, loading, failed } = useActivity();
  const count = loading || failed ? 0 : unread.size;
  const badge = count > 0 && <span className="activity-badge" aria-hidden>{count > 99 ? '99+' : count}</span>;
  const activityLabel = count ? `Activity, ${count} unread` : 'Activity';
  const { pathname, search } = useLocation();
  const active = sections.find(({ routes }) => routes.some(route => matchPath(route, pathname)))?.href;
  const navigate = useNavigate();
  const searching = !!matchPath('/search', pathname);
  const isPhone = usePhone();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim();
  const main = useRef<HTMLElement>(null);
  // A new page removes the link that opened it: focus goes to the content,
  // not back to the top of the document. Left alone when something still has it.
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body || !active.isConnected) main.current?.focus({ preventScroll: true });
  }, [pathname]);
  const [term, setTerm] = useState('');
  const keyword = new URLSearchParams(search).get('q') ?? '';
  useEffect(() => { setTerm(keyword); }, [keyword, pathname]);
  const changeSearch = (next: boolean) => {
    setOpen(next);
    setQuery(next ? keyword : '');
  };

  const sectionLink = ({ href, label, icon, iconCurrent }: typeof sections[number]) => (
    <Link key={href} to={href.slice(1)} className={isPhone ? undefined : 'site-shell__link'}
      aria-label={label === 'Activity' ? activityLabel : undefined}
      aria-current={href === active ? 'page' : undefined}>
      <Icon name={href === active ? iconCurrent : icon} size={isPhone ? 'lg' : 'md'} aria-hidden />
      {label}{label === 'Activity' && badge}
    </Link>
  );

  return (
    <div className="site-shell">
      <button className="site-shell__skip tui-visually-hidden--focusable" onClick={() => main.current?.focus()}>Skip to content</button>
      <header className="site-shell__header">
        <Link className="site-shell__brand" to="/" aria-label={NAME}>
          <img src={logo} width={isPhone ? 144 : 168} height={isPhone ? 48 : 56} alt="" />
        </Link>
        {!isPhone && (
          <form role="search" className="site-shell__search" onSubmit={event => {
            event.preventDefault();
            if (term.trim()) navigate('/search?q=' + encodeURIComponent(term.trim()));
          }}>
            <SearchInput value={term} onValueChange={setTerm} data-site-search
              aria-label="Search discussions" placeholder="Search discussions…" />
          </form>
        )}
        <div className="site-shell__header-account">
          {isPhone ? (
            <IconButton data-site-search icon="search" label="Search discussions" aria-haspopup="dialog"
              aria-current={searching ? 'page' : undefined} size="md" variant="ghost" theme="neutral"
              onClick={() => changeSearch(true)} />
          ) : <nav className="site-shell__nav" aria-label="Main">{sections.filter(section => section.href !== '#/').map(sectionLink)}</nav>}
          {account(
            <Button variant="ghost" className="site-shell__account" aria-label={`Your account, ${me.name}`}>
              <Avatar name={me.name} size="sm" decorative />
            </Button>
          )}
        </div>
      </header>
      <main ref={main} className="site-shell__content" tabIndex={-1}>{children}</main>
      <CommandPalette open={open} onOpenChange={changeSearch}
        onSelect={() => navigate('/search?q=' + encodeURIComponent(q))} shortcut="mod+k" inputValue={query} onInputChange={setQuery}
        labels={{ title: 'Search discussions', placeholder: 'Search discussions…' }}
        restoreFocusTo={() => document.querySelector<HTMLElement>('[data-site-search]')}>
        {q && <CommandPalette.Group>
          <CommandPalette.Item value="all" textValue={q} icon="search">
            Search discussions for “{q}”
          </CommandPalette.Item>
        </CommandPalette.Group>}
      </CommandPalette>
      {isPhone && (
        <nav className="site-shell__bar" aria-label="Main">
          <ul className="site-nav-bar" role="list">
            {sections.map(section => <li key={section.href}>{sectionLink(section)}</li>)}
          </ul>
        </nav>
      )}
    </div>
  );
}
