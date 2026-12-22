import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Card, Chip, SearchInput, Select, Sidebar, Skeleton } from '@tangible/ui';
import { EmptyState } from '../shared/EmptyState';
import FilmCard from './FilmCard';
import FilmFilters from './FilmFilters';
import type { ListedFilm } from './film';
import {
  NO_FILTERS,
  SORTS,
  activeFilters,
  loosen,
  type FilmFilterValues,
  type FilmSort,
} from './filtering';
import { useFilmCatalog } from './useFilmCatalog';
import './FilmListing.css';

export type { ListedFilm };

export interface ListingView {
  query: string;
  values: FilmFilterValues;
  sort: FilmSort;
  pages: number;
  scrollY: number;
  filmKey: string;
}

// A TMDB result gets a new local id when someone opens it for the first time.
const filmKey = (film: ListedFilm) => film.tmdbId ? `tmdb:${film.tmdbId}` : film.id;

export interface FilmListingProps {
  /** Local films in most discussed order */
  films: ListedFilm[];
  /** Enables the “Not seen by me” filter for members. */
  hasSeen?: (film: ListedFilm) => boolean;
  initialView?: ListingView;
  onOpen: (view: ListingView) => void;
  defaultPerson?: string;
}

/** How many cards a page of the grid adds */
const PAGE = 24;

/**
 * The films, to look through: a search field, filters and a sort over a grid
 * of film cards. From the Tangible UI pattern "Film listing"
 * (https://design.tangible.one/patterns/films).
 *
 * - Search and filters apply as they're set. The count of films is on the
 *   page and announced as it changes (one polite live region, mounted for
 *   the page's life).
 * - Every filter in force is a chip above the grid that takes it off, with
 *   "Clear all" beside them, so what's narrowing the list is never out of
 *   sight in a closed panel.
 * - On a wide screen the filters are a card beside the grid that stays
 *   put as the grid scrolls. Below 1024px they're a drawer behind a
 *   "Filters" button that counts those in force; its footer says how many
 *   films the choices leave.
 * - No films left: the shared empty state says which one filter (or the
 *   search) to let go of to bring the most back, and its one button does
 *   that. With no single thing to blame, the button clears everything.
 * - The grid shows 24 and adds 24 at a press, and focus moves to the first
 *   of the new cards, so the keyboard carries on from where the list grew.
 * - Taking a filter off removes the control that did it, so focus is sent
 *   somewhere that's still there: the next chip, or the count of films.
 *
 * Merge filtered local films with pages from TMDB.
 */
export default function FilmListing({ films, hasSeen, initialView, onOpen, defaultPerson }: FilmListingProps) {
  const [query, setQuery] = useState(initialView?.query ?? '');
  const [values, setValues] = useState<FilmFilterValues>(initialView?.values ?? { ...NO_FILTERS, person: defaultPerson });
  const [sort, setSort] = useState<FilmSort>(initialView?.sort ?? 'popular');
  const [pages, setPages] = useState(initialView?.pages ?? 1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const wide = useMediaQuery('(min-width: 1024px)');
  const filtersButton = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // Restore after the app's route-level scroll reset, once on returning.
  useEffect(() => {
    if (!initialView) return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo(0, initialView.scrollY);
      const link = root.current?.querySelector<HTMLElement>(`[data-film="${CSS.escape(initialView.filmKey)}"] a`);
      link?.focus({ preventScroll: true });
      link?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  // Where focus goes once the page has redrawn: see the note above
  const [focus, setFocus] = useState<{ to: 'count' | 'drawer' } | { to: 'chip' | 'card'; index: number }>();
  const titleId = useId();
  const filtersId = useId();
  const sortId = useId();

  const { options, found, remote } = useFilmCatalog(films, query, values, sort, hasSeen);
  const loading = remote.pending && !found.length;
  const sorts = options.scored ? SORTS : SORTS.filter((item) => item.value !== 'score');
  const active = activeFilters(values);
  const narrowed = active.length > 0 || query.trim() !== '';
  const shown = found.slice(0, pages * PAGE);
  const count = `${shown.length} ${shown.length === 1 ? 'film' : 'films'}`;
  const canLoad = remote.more || shown.length < found.length;
  const showMore = async () => {
    if (!remote.failed && remote.more && (!['discussed', 'score'].includes(sort) || shown.length === found.length)) {
      const next = await remote.next();
      if (next.isError) return;
    }
    setPages(n => n + 1);
    setFocus({ to: 'card', index: shown.length });
  };
  // Only worked out when there's nothing to show
  const hint = found.length === 0 && narrowed ? loosen(films, query, values, hasSeen) : undefined;

  // A new search starts from the top of its results
  const change = (next: FilmFilterValues) => {
    setValues(next);
    setPages(1);
  };
  const clear = () => {
    change(NO_FILTERS);
    setQuery('');
    setFocus({ to: 'count' });
  };

  useEffect(() => {
    if (!focus) return;
    const find = (selector: string) => root.current?.querySelectorAll<HTMLElement>(selector) ?? [];
    const count = find('.film-listing__count')[0];
    if (focus.to === 'count') count?.focus();
    if (focus.to === 'drawer') document.querySelector<HTMLElement>('.film-listing__drawer-show')?.focus();
    if (focus.to === 'card') (find('.film-listing__grid > li a')[focus.index] ?? count)?.focus();
    if (focus.to === 'chip') {
      const chips = find('.film-listing__active .tui-chip button');
      (chips[Math.min(focus.index, chips.length - 1)] ?? count)?.focus();
    }
    setFocus(undefined);
  }, [focus]);

  // Leaving the narrow layout takes the drawer with it
  useEffect(() => {
    if (wide) setDrawerOpen(false);
  }, [wide]);

  const filters = <FilmFilters values={values} onChange={change} options={options} member={!!hasSeen} />;

  return (
    <div className="film-listing" ref={root}>
      <h1 id={titleId} className="film-listing__title browse-title">
        Films
      </h1>

      <div className="film-listing__bar">
        {/* A filter on this page, not site search, so no search landmark */}
        <SearchInput
          value={query}
          onValueChange={(value) => {
            setQuery(value);
            setPages(1);
          }}
          placeholder="Search by title or title and year…"
          aria-label="Search films by title"
          className="film-listing__search"
        />
        {!wide && (
          <Button
            ref={filtersButton}
            variant="outline"
            theme="secondary"
            leftIconName="filter-lines"
            onClick={() => setDrawerOpen(true)}
          >
            Filters
            {active.length > 0 && (
              <Chip size="xs" theme="primary" variant="solid">
                {active.length}
                <span className="tui-visually-hidden"> set</span>
              </Chip>
            )}
          </Button>
        )}
        <div className="film-listing__sort">
          <span id={sortId} className="film-listing__sort-label">
            Sort
          </span>
          <Select value={sort} onValueChange={(value) => { if (value) { setSort(value as FilmSort); setPages(1); } }} aria-labelledby={sortId}>
            <Select.Trigger />
            <Select.Content>
              {sorts.map((item) => (
                <Select.Option key={item.value} value={item.value}>
                  {item.label}
                </Select.Option>
              ))}
            </Select.Content>
          </Select>
        </div>
      </div>

      <div className="film-listing__body">
        {wide && (
          <section className="film-listing__filters" aria-labelledby={filtersId}>
            <Card>
              <Card.Head>
                <h2 id={filtersId} className="film-listing__filters-title">
                  Filters
                </h2>
              </Card.Head>
              <Card.Body>{filters}</Card.Body>
            </Card>
          </section>
        )}

        <div className="film-listing__results">
          <div className="film-listing__summary">
            {/* Mounted for the page's life, so each change is announced */}
            <p className="film-listing__count" role="status" tabIndex={-1}>
              {remote.pending ? 'Loading films…' : remote.fetching ? 'Loading more films…' : canLoad ? `Showing ${count}` : count}
            </p>
            {active.length > 0 && (
              <ul className="film-listing__active" role="list" aria-label="Filters set">
                {active.map((item, index) => (
                  <li key={item.key}>
                    <Chip
                      size="sm"
                      onRemove={() => {
                        change(item.without);
                        setFocus({ to: 'chip', index });
                      }}
                      removeLabel={`Remove filter: ${item.label}`}
                    >
                      {item.label}
                    </Chip>
                  </li>
                ))}
                <li>
                  <Button
                    size="sm"
                    variant="link"
                    onClick={() => {
                      change(NO_FILTERS);
                      setFocus({ to: 'count' });
                    }}
                  >
                    Clear all
                  </Button>
                </li>
              </ul>
            )}
          </div>

          {remote.failed && (
            <div className="row" role="alert">
              <span>Couldn’t load {remote.more ? 'more' : 'TMDB'} films.</span>
              <Button variant="link" label="Try again" onClick={() => void remote.retry()} />
            </div>
          )}
          {loading ? (
            <ul className="film-listing__grid" role="list" aria-hidden="true">
              {Array.from({ length: 12 }, (_, index) => (
                <li key={index} className="film-listing__placeholder">
                  <Skeleton shape="block" className="film-listing__placeholder-poster" />
                  <Skeleton />
                  <Skeleton className="film-listing__placeholder-meta" />
                </li>
              ))}
            </ul>
          ) : !found.length && remote.failed ? null : !found.length && remote.more ? (
            <p>No matches on the pages loaded so far.</p>
          ) : found.length === 0 ? (
            <EmptyState
              icon="search"
              title={narrowed ? 'No films match' : 'No films yet'}
              description={
                !narrowed
                  ? 'Films will show here once the catalogue has some.'
                  : hint
                    ? `Without ${hint.label} there ${hint.count === 1 ? 'is 1 film' : `are ${hint.count} films`}.`
                    : 'Nothing in the catalogue fits everything you’ve set.'
              }
              action={
                narrowed && (
                  <Button
                    size="sm"
                    variant="outline"
                    theme="secondary"
                    onClick={
                      hint
                        ? () => {
                            setQuery(hint.query);
                            change(hint.values);
                            setFocus({ to: 'count' });
                          }
                        : clear
                    }
                  >
                    {hint ? hint.action : 'Clear search and filters'}
                  </Button>
                )
              }
            />
          ) : (
            <ul className="film-listing__grid" role="list" aria-labelledby={titleId}>
              {shown.map((film) => (
                <li key={film.id} data-film={filmKey(film)}>
                  <FilmCard film={film} onOpen={() => onOpen({
                    query, values, sort, pages, scrollY: window.scrollY, filmKey: filmKey(film),
                  })} />
                </li>
              ))}
            </ul>
          )}
          {canLoad && (!remote.failed || shown.length < found.length) && !remote.pending && (
            <div className="film-listing__more">
              <Button variant="outline" theme="secondary" loading={remote.fetching} onClick={() => void showMore()}>
                Show more films
              </Button>
            </div>
          )}
        </div>
      </div>

      {!wide && (
        <Sidebar
          drawer
          position="right"
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          // Safari doesn't focus a clicked button, so name where focus goes back to
          restoreFocusTo={filtersButton}
          aria-label="Filters"
          className="film-listing__drawer"
        >
          <Sidebar.Header>
            <h2 className="film-listing__filters-title">Filters</h2>
          </Sidebar.Header>
          <div className="film-listing__drawer-body">{filters}</div>
          <Sidebar.Footer>
            <div className="film-listing__drawer-actions">
              <Button className="film-listing__drawer-show" onClick={() => setDrawerOpen(false)}>
                {found.length > 0 ? `Show ${count}` : 'No films match: close'}
              </Button>
              {active.length > 0 && (
                <Button
                  variant="outline"
                  theme="secondary"
                  onClick={() => {
                    change(NO_FILTERS);
                    setFocus({ to: 'drawer' });
                  }}
                >
                  Clear all
                </Button>
              )}
            </div>
          </Sidebar.Footer>
        </Sidebar>
      )}
    </div>
  );
}

/** Whether a media query matches. On a server, and for the first paint over server markup, it doesn't. */
function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
