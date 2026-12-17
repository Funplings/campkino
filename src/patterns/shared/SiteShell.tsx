// Adapted from Tangible UI's Side tray, https://design.tangible.one/patterns/films#site-shell
import { useRef, useState, type ReactNode } from 'react';
import { Avatar, Button, CommandPalette, Icon, IconButton, NavMenu, Sidebar } from '@tangible/ui';
import { matchPath, useLocation } from 'react-router-dom';
import { useFilmOptions } from '../../components';
import { NAME } from '../../name';
import { useStore } from '../../store';
import { usePhone } from '../../usePhone';
import './SiteShell.css';

const sections = [
  { href: '#/', routes: ['/'], label: 'Home', icon: 'home', iconCurrent: 'home-solid' },
  { href: '#/discussions', routes: ['/discussions', '/discussion/:id', '/new'], label: 'Discussions', icon: 'message', iconCurrent: 'message-solid' },
  { href: '#/films', routes: ['/films', '/film/:id/*', '/tmdb/:id'], label: 'Films', icon: 'film', iconCurrent: 'film-solid' },
  { href: '#/watched', routes: ['/watched', '/log'], label: 'Watched', icon: 'checklist', iconCurrent: 'checklist' },
] as const;

type Props = { account: (trigger: ReactNode) => ReactNode; children: ReactNode };

export default function SiteShell({ account, children }: Props) {
  const { me } = useStore();
  const { pathname } = useLocation();
  const active = sections.find(({ routes }) => routes.some(route => matchPath(route, pathname)))?.href;
  const searching = !!matchPath('/search', pathname);
  const isPhone = usePhone();
  const [collapsed, setCollapsed] = useState(true);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim();
  const { options } = useFilmOptions(q);
  const main = useRef<HTMLElement>(null);
  const avatar = <Avatar name={me.name} size={isPhone ? "sm" : "xs"} decorative />;
  const member = isPhone ? account(
    <Button variant="ghost" className="site-shell__account" aria-label={`Your account, ${me.name}`}>{avatar}</Button>
  ) : (
    <NavMenu><NavMenu.Group>{account(<NavMenu.Item prefix={avatar}>{me.name}</NavMenu.Item>)}</NavMenu.Group></NavMenu>
  );
  const brand = (
    <a className="site-shell__brand" href="#/" aria-label={NAME}>
      <span className="site-shell__mark" aria-hidden="true">CK</span>
      {(isPhone || !collapsed) && <span className="site-shell__brand-name">{NAME}</span>}
    </a>
  );
  const search = (
    <IconButton data-site-search icon="search" label="Search" aria-haspopup="dialog"
      aria-current={searching ? 'page' : undefined} aria-keyshortcuts="Meta+K Control+K" size="md" variant="ghost" theme="neutral"
      showTooltip tooltipSide="bottom" onClick={() => setOpen(true)} />
  );

  return (
    <div className="site-shell">
      <button className="site-shell__skip tui-visually-hidden--focusable" onClick={() => main.current?.focus()}>Skip to content</button>
      {isPhone ? (
        <header className="site-shell__header">
          {brand}
          <div className="site-shell__header-account">{search}{member}</div>
        </header>
      ) : (
        <div className="site-shell__side">
          <Sidebar collapsible collapsed={collapsed} onCollapsedChange={setCollapsed} aria-label={NAME} className="site-shell__sidebar">
            <div className="site-shell__top">{brand}</div>
            <Sidebar.Toggle labels={{ expand: 'Show labels', collapse: 'Hide labels' }} showTooltip tooltipSide="right" />
            <Sidebar.Nav aria-label="Main">
              <NavMenu>
                <NavMenu.Item data-site-search aria-keyshortcuts="Meta+K Control+K" icon="search" current={searching ? 'page' : undefined} onClick={() => setOpen(true)} aria-haspopup="dialog"
                  suffix={<kbd className="site-nav-shortcut">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>}>
                  Search
                </NavMenu.Item>
                {sections.map(({ href, label, icon, iconCurrent }) => (
                  <NavMenu.Item key={href} href={href} icon={icon} iconCurrent={iconCurrent} current={href === active ? 'page' : undefined}>{label}</NavMenu.Item>
                ))}
              </NavMenu>
            </Sidebar.Nav>
            <Sidebar.Footer>{member}</Sidebar.Footer>
          </Sidebar>
        </div>
      )}
      <main ref={main} className="site-shell__content" tabIndex={-1}>{children}</main>
      <CommandPalette open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery(''); }}
        shortcut="mod+k" inputValue={query} onInputChange={setQuery}
        labels={{ title: 'Search the site', placeholder: 'Search films and discussions…' }}
        restoreFocusTo={() => document.querySelector<HTMLElement>('[data-site-search]')}>
        {q && <CommandPalette.Group>
          <CommandPalette.Item value="all" href={`#/search?q=${encodeURIComponent(q)}`} icon="search">
            All results for “{q}”
          </CommandPalette.Item>
          {options.slice(0, 6).map(({ id, label }) => (
            <CommandPalette.Item key={id} value={id} href={id.startsWith('tmdb:') ? `#/tmdb/${id.slice(5)}` : `#/film/${id}`}
              icon="film" textValue={label}>{label}</CommandPalette.Item>
          ))}
        </CommandPalette.Group>}
      </CommandPalette>
      {isPhone && (
        <nav className="site-shell__bar" aria-label="Main">
          <ul className="site-nav-bar" role="list">
            {sections.map(({ href, label, icon, iconCurrent }) => (
              <li key={href}><a href={href} aria-current={href === active ? 'page' : undefined}>
                <Icon name={href === active ? iconCurrent : icon} size="lg" />{label}
              </a></li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
