// Adapted from Tangible UI's Side tray, https://design.tangible.one/patterns/films#site-shell
import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Avatar, Button, CommandPalette, Icon, IconButton, NavMenu, Sidebar } from '@tangible/ui';
import { matchPath, useLocation } from 'react-router-dom';
import { useFilmOptions } from '../../components';
import { NAME } from '../../name';
import { useStore } from '../../store';
import './SiteShell.css';

const sections = [
  { href: '#/', routes: ['/', '/discussion/:id', '/new'], label: 'Discussions', icon: 'system/message' },
  { href: '#/films', routes: ['/films', '/film/:id/*', '/tmdb/:id'], label: 'Films', icon: 'lms/item-type-video' },
  { href: '#/watched', routes: ['/watched'], label: 'Watched', icon: 'system/checklist' },
  { href: '#/log', routes: ['/log'], label: 'Log a film', icon: 'system/plus' },
] as const;

const phone = window.matchMedia('(max-width: 767px)');
function subscribe(change: () => void) {
  phone.addEventListener('change', change);
  return () => phone.removeEventListener('change', change);
}

type Props = { account: (trigger: ReactNode) => ReactNode; children: ReactNode };

export default function SiteShell({ account, children }: Props) {
  const { me } = useStore();
  const { pathname } = useLocation();
  const active = sections.find(({ routes }) => routes.some(route => matchPath(route, pathname)))?.href;
  const searching = !!matchPath('/search', pathname);
  const isPhone = useSyncExternalStore(subscribe, () => phone.matches);
  const [collapsed, setCollapsed] = useState(true);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim();
  const { options } = useFilmOptions(q);
  const main = useRef<HTMLElement>(null);
  const compact = isPhone || collapsed;
  const avatar = <Avatar name={me.name} size="sm" decorative />;
  const member = compact ? account(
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
    <IconButton data-site-search icon="system/search" label="Search" aria-haspopup="dialog"
      aria-current={searching ? 'page' : undefined} aria-keyshortcuts="Meta+K Control+K" size="md" variant="ghost" theme="neutral"
      showTooltip tooltipSide={isPhone ? 'bottom' : 'right'} onClick={() => setOpen(true)} />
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
            {/* This version of Sidebar hides Sidebar.Nav and Footer when collapsed. */}
            <nav aria-label="Main" className="site-shell__links">
              {collapsed ? <>
                {search}
                {sections.map(({ href, label, icon }) => (
                  <IconButton key={href} href={href} icon={icon} label={label} size="md" variant="ghost" theme="neutral"
                    aria-current={href === active ? 'page' : undefined} showTooltip tooltipSide="right" />
                ))}
              </> : (
                <NavMenu>
                  <NavMenu.Item data-site-search icon="system/search" current={searching ? 'page' : undefined} onClick={() => setOpen(true)} aria-haspopup="dialog"
                    suffix={<kbd className="site-nav-shortcut">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>}>
                    Search
                  </NavMenu.Item>
                  {sections.map(({ href, label, icon }) => (
                    <NavMenu.Item key={href} href={href} icon={icon} current={href === active ? 'page' : undefined}>{label}</NavMenu.Item>
                  ))}
                </NavMenu>
              )}
            </nav>
            <div className="site-shell__member">{member}</div>
          </Sidebar>
        </div>
      )}
      <main ref={main} className="site-shell__content" tabIndex={-1}>{children}</main>
      <CommandPalette open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery(''); }}
        shortcut="mod+k" inputValue={query} onInputChange={setQuery}
        labels={{ title: 'Search the site', placeholder: 'Search films and discussions…' }}
        restoreFocusTo={() => document.querySelector<HTMLElement>('[data-site-search]')}>
        {q && <CommandPalette.Group>
          <CommandPalette.Item value="all" href={`#/search?q=${encodeURIComponent(q)}`} icon="system/search">
            All results for “{q}”
          </CommandPalette.Item>
          {options.slice(0, 6).map(({ id, label }) => (
            <CommandPalette.Item key={id} value={id} href={id.startsWith('tmdb:') ? `#/tmdb/${id.slice(5)}` : `#/film/${id}`}
              icon="lms/item-type-video" textValue={label}>{label}</CommandPalette.Item>
          ))}
        </CommandPalette.Group>}
      </CommandPalette>
      {isPhone && (
        <nav className="site-shell__bar" aria-label="Main">
          <ul className="site-nav-bar" role="list">
            {sections.map(({ href, label, icon }) => (
              <li key={href}><a href={href} aria-current={href === active ? 'page' : undefined}>
                <Icon name={icon} size="md" />{label}
              </a></li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
