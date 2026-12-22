import { Avatar, Button, Card, Chip, Combobox, DataTable, Icon, MultiCombobox, Pager, Tabs, useToast, type ButtonProps, type DataTableProps } from '@tangible/ui';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fold } from './search';
import { usePhone } from './usePhone';
import { NAME } from './name';
import { ago, cleanTags, dateTime, sameFilm, useStore } from './store';
import { posterUrl, useTmdbSearch } from './tmdb';
import { needsDetails, type Film, type Thread } from './types';

export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} — ${NAME}`; }, [title]);
}

/** Runs something that can fail on the server. Keeps the form as it is and says so when it fails. */
type FocusTarget = () => (Element | null | undefined)[];

/**
 * Removing the focused control (a chip's ×, a row's Remove, a "Show more" on
 * the last page) drops focus to the page, and keyboard and screen reader users
 * start again from the top. Call the returned function before such a change,
 * with the places focus should go, best first: once a render leaves focus on
 * the page, the first one still there takes it. A heading gets tabindex -1.
 */
/** A refused submit: once the errors have rendered, the first invalid field takes focus. */
export function focusFirstInvalid(form: HTMLFormElement) {
  requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

export function useFocusRescue() {
  const pending = useRef<{ target: FocusTarget; until: number } | null>(null);
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    if (Date.now() > p.until) { pending.current = null; return; }
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    pending.current = null;
    const next = p.target().find((el): el is HTMLElement => el instanceof HTMLElement && el.isConnected);
    if (!next) return;
    if (/^H[1-6]$/.test(next.tagName) && !next.hasAttribute('tabindex')) next.tabIndex = -1;
    next.focus();
  });
  // Removals that wait on the server land a few renders later; give them a while.
  return useCallback((target: FocusTarget) => { pending.current = { target, until: Date.now() + 10_000 }; }, []);
}

export function useAct(failure = 'This was not saved. Try again.') {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await job(); } catch (e) { console.error(e); toast({ stripe: true, theme: 'danger', title: failure }); }
    setBusy(false);
  };
  return { busy, act };
}

/** A Button to an app route. TUI's RouterProvider (main.tsx) sends it through the router, so Back keeps draft protection. */
export function LinkButton({ to, ...props }: { to: string } & Pick<ButtonProps, 'label' | 'leftIconName' | 'variant' | 'size' | 'theme'>) {
  return <Button {...props} href={to} />;
}

export function Columns({ children, side }: { children: ReactNode; side: ReactNode }) {
  return (
    <div className="columns">
      <div className="stack">{children}</div>
      {side && <aside className="stack">{side}</aside>}
    </div>
  );
}

export function Panel({ title, children, foot }: { title: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <Card as="section" variant="elevated">
      <Card.Head><h2 className="panel-title">{title}</h2></Card.Head>
      <Card.Body>{children}</Card.Body>
      {foot && <Card.Foot>{foot}</Card.Foot>}
    </Card>
  );
}

export function MemberLink({ id, avatar = false }: { id: string; avatar?: boolean }) {
  const { nameOf, member } = useStore();
  if (!member(id)) return <span className="member-link">{nameOf(id)}</span>;
  return (
    <Link to={`/member/${id}`} className="member-link">
      {avatar && <Avatar name={member(id)?.name ?? '?'} size="sm" decorative />}
      {nameOf(id)}
    </Link>
  );
}

export function SubjectLink({ thread }: { thread: Thread }) {
  const { filmName } = useStore();
  return thread.person ? <Link to={`/person/${thread.person.id}`}>{thread.person.name}</Link>
    : <Link to={`/film/${thread.filmId}`}>{filmName(thread.filmId)}</Link>;
}

export function CategoryChip({ category }: { category: Thread['category'] }) {
  const serious = category === 'serious';
  return <Chip size="xs" variant="solid" theme={serious ? 'danger' : 'warning'} className={serious ? undefined : 'category-casual'}>
    {serious ? 'Serious' : 'Casual'}
  </Chip>;
}

const discussionTabs = { all: 'All', serious: 'Serious', casual: 'Casual' };

export function discussionFilter(params: URLSearchParams) {
  const category = params.get('category');
  return category === 'serious' || category === 'casual' ? category : 'all';
}

export function DiscussionTabs({ label, children }: { label: string; children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const active = discussionFilter(params);
  const select = (value: string) => {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete('category');
    else next.set('category', value);
    next.delete('page');
    setParams(next, { replace: true, preventScrollReset: true });
  };
  return (
    <Tabs variant="underline" value={active} onValueChange={select}>
      <Tabs.List aria-label={label}>
        {Object.entries(discussionTabs).map(([value, title]) =>
          <Tabs.Tab key={value} value={value}>{title}</Tabs.Tab>)}
      </Tabs.List>
      {Object.keys(discussionTabs).map(value => (
        <Tabs.Panel key={value} value={value}>{active === value && children}</Tabs.Panel>
      ))}
    </Tabs>
  );
}

export function DiscussionSections({ threads, name, start }: { threads: Thread[]; name: string; start?: string }) {
  const [params] = useSearchParams();
  const active = discussionFilter(params);
  return (
    <section className="stack-sm">
      {start && <div className="title-row">
        <h2 className="h2">Discussions</h2>
        <LinkButton to={active === 'all' ? start : `${start}&category=${active}`}
          label="Start a discussion" size="sm" variant="outline" />
      </div>}
      <DiscussionTabs label={`Discussions about ${name}`}>
        <div className="stack-sm">
          <ThreadTable threads={active === 'all' ? threads : threads.filter(t => t.category === active)}
            films={false} paginate label={`${discussionTabs[active]} discussions about ${name}`}
            empty={active === 'all' ? 'No discussions yet.' : `No ${active} discussions yet.`} />
        </div>
      </DiscussionTabs>
    </section>
  );
}

/** Keep marked titles out of every list, including link text for screen readers. */
export function ThreadLink({ thread, className }: { thread: Thread; className?: string }) {
  return (
    <Link to={`/discussion/${thread.id}`} className={className}>
      {thread.titleSpoiler ? 'Title hidden (spoilers)' : thread.title}
    </Link>
  );
}



const postedOn = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function ThreadDate({ at }: { at: number }) {
  return <time dateTime={new Date(at).toISOString()}>{postedOn.format(at)}</time>;
}

export function ReplyCount({ count }: { count: number }) {
  return (
    <Chip size="sm" className="thread-replies">
      <Icon name="comments" size="md" />
      <span>{count}<span className="tui-visually-hidden">{count === 1 ? ' reply' : ' replies'}</span></span>
    </Chip>
  );
}

/** The plain list from the old message boards. */
export function ThreadTable({ threads, label, films = true, paginate = false, empty }: { threads: Thread[]; label: string; films?: boolean; paginate?: boolean; empty?: ReactNode }) {
  const { lastPost, film } = useStore();
  const phone = usePhone();
  useDetails(films ? threads.flatMap(t => t.filmId ?? []) : []);
  // The same width in every row, so that the titles line up.
  const posters = films ? 1 : 0;
  const columns = useMemo<DataTableProps<Thread>['columns']>(() => [
    {
      id: 'title', header: 'Discussion', enableSorting: false,
      cell: ({ row: { original: t } }) => (
        <div className="thread-cell">
          {posters > 0 && (
            // The film names below are the same links, so these are for the mouse only.
            <div className="thread-posters" style={{ '--posters': posters } as CSSProperties} aria-hidden>
              {t.person?.profile && <img src={posterUrl(t.person.profile)} alt="" width={40} height={60} />}
              {(t.filmId ? [t.filmId] : []).map((id) => {
                const f = film(id);
                return (
                  <Link key={id} to={`/film/${id}`} tabIndex={-1} title={f?.title}>
                    {f?.poster && <img src={posterUrl(f.poster, 92)} srcSet={`${posterUrl(f.poster)} 2x`} width={40} height={60} alt="" loading="lazy" />}
                  </Link>
                );
              })}
            </div>
          )}
          <div className="thread-cell__text">
            {films && !phone && <div className="thread-films"><SubjectLink thread={t} /></div>}
            <ThreadLink thread={t} className="thread-title" />
            <div className="meta thread-author">
              <CategoryChip category={t.category} />
              <MemberLink id={t.posts[0].authorId} avatar />
              {phone && !films ? <ThreadDate at={t.posts[0].at} /> : <span className="thread-date">{dateTime(t.posts[0].at)}</span>}
            </div>
            {films && phone && <div className="meta thread-films"><SubjectLink thread={t} /></div>}
            <div className="meta thread-cell__mobile">
              <ReplyCount count={t.posts.length - 1} />
              <span>{ago(lastPost(t))}</span>
            </div>
          </div>
        </div>
      ),
    },
    { id: 'replies', header: 'Replies', enableSorting: false, cell: ({ row }) => row.original.posts.length - 1 },
    { id: 'latest', header: 'Latest post', enableSorting: false, cell: ({ row }) => <span className="nowrap">{ago(lastPost(row.original))}</span> },
  ], [films, phone, lastPost, film, posters]);

  const top = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const totalPages = Math.ceil(threads.length / pageSize);
  const current = Math.min(page, totalPages);
  const changePage = (next: number) => {
    setPage(next);
    top.current?.scrollIntoView({ block: 'start' });
  };
  const pager = paginate && threads.length > 10 && (
    <Pager currentPage={current} totalPages={totalPages} onPageChange={changePage}
      pageSize={pageSize} pageSizeOptions={[10, 20, 50]} navStyle="icon" mode={phone ? 'simple' : 'smart'}
      onPageSizeChange={size => { setPageSize(size); changePage(1); }} />
  );
  if (threads.length === 0) return <div className="empty">{empty ?? 'No discussions yet.'}</div>;
  return (
    <>
      {pager && <div className="discussion-pager" ref={top}>{pager}</div>}
      <DataTable
        className="threads" aria-label={label} data={paginate ? threads.slice((current - 1) * pageSize, current * pageSize) : threads} columns={columns}
        getRowId={(t) => t.id} enablePagination={false}
      />
    </>
  );
}

const TMDB = 'tmdb:';

/** Tangible's comboboxes leave filtering to the app. Keep TMDB relevance and include hand-entered titles. */
export function useFilmOptions(query: string, tmdbOnly = false) {
  const { data, filmName, addTmdbFilm } = useStore();
  const { films: found, pending, failed } = useTmdbSearch(query);
  const ours = useMemo(() => {
    const q = fold(query);
    const key = (title: string) => fold(title).replace(/^the /, '');
    const starts = (title: string) => key(title).startsWith(q) || fold(title).startsWith(q);
    return data.films
      .filter((f) => (!tmdbOnly || f.tmdbId) && fold(filmName(f.id)).includes(q))
      .sort((x, y) => Number(starts(y.title)) - Number(starts(x.title)) || key(x.title).localeCompare(key(y.title)))
      .map((f) => ({ id: f.id, label: filmName(f.id) }));
  }, [data.films, filmName, query, tmdbOnly]);

  const options: typeof ours = [];
  for (const t of found) {
    const match = sameFilm(data.films, t);
    const known = tmdbOnly && !match?.tmdbId ? undefined : match;
    const id = known?.id ?? `${TMDB}${t.tmdbId}`;
    if (!options.some((o) => o.id === id)) options.push({ id, label: known ? filmName(known.id) : `${t.title} (${t.year})` });
  }
  const matched = new Set(options.map(o => o.id));
  options.push(...ours.filter(o => !matched.has(o.id)));
  /** Turns a chosen option into one of our films. */
  const choose = async (id: string) => (id.startsWith(TMDB) ? addTmdbFilm(Number(id.slice(TMDB.length))) : id);
  const status = pending ? 'Searching…' : failed ? 'The full film list is not available now' : options.length ? undefined : 'No films found';
  return { options, choose, status };
}

type PickerAria = { id?: string; 'aria-labelledby'?: string; 'aria-describedby'?: string };

export function FilmCombobox({ value, onChange, tmdbOnly, ...aria }: PickerAria & { tmdbOnly?: boolean; value?: string; onChange: (id: string | undefined) => void }) {
  const { filmName } = useStore();
  const [text, setText] = useState(value ? filmName(value) : '');
  const [query, setQuery] = useState('');
  const { options, choose, status } = useFilmOptions(query, tmdbOnly);
  const { busy, act } = useAct('This film was not added. Try again.');
  const pick = (id: string) => {
    setText(options.find((o) => o.id === id)?.label ?? '');
    void act(async () => {
      try { onChange(await choose(id)); } catch (e) { onChange(undefined); setText(''); throw e; }
    });
  };
  return (
    <Combobox
      {...aria} disabled={busy} value={value ?? null} inputValue={text} clearable placeholder="Search for a film"
      filterMode="when-searching" onQueryChange={setQuery}
      // Editing the text drops the old choice, so the form never saves a film the field doesn't show.
      onInputChange={(v) => { setText(v); if (value && v !== filmName(value)) onChange(undefined); }}
      onValueChange={(v) => { if (v === undefined || v === '') { onChange(undefined); setText(''); } else pick(String(v)); }}
    >
      <Combobox.Content emptyMessage={status}>
        {options.map((o) => <Combobox.Option key={o.id} value={o.id} textValue={o.label}>{o.label}</Combobox.Option>)}
      </Combobox.Content>
    </Combobox>
  );
}

/** Type to find one of your tags, or Enter to add a new one. Save also includes any text still in the field. */
export function TagsInput({ tags, onTags, text, onText, ...aria }: PickerAria & {
  tags: string[]; onTags: (tags: string[]) => void; text: string; onText: (text: string) => void;
}) {
  const { myTags } = useStore();
  const query = fold(text);
  // This film's tags first, then your others; the closest matches lead.
  const options = [...new Set([...tags, ...myTags()])]
    .filter(tag => !query || fold(tag).includes(query))
    .sort((a, b) => Number(fold(b).startsWith(query)) - Number(fold(a).startsWith(query)))
    .slice(0, 20);
  return (
    <MultiCombobox
      {...aria} value={tags} onValueChange={(next) => onTags(cleanTags(next.map(String)))}
      inputValue={text} onInputChange={onText} max={30} placeholder="Add a tag"
      onCreate={(tag) => onTags(cleanTags([...tags, tag]))}
      labels={{ create: (tag) => `Add tag “${tag}”` }}
    >
      <MultiCombobox.Content>
        {options.map((tag) => <MultiCombobox.Option key={tag} value={tag}>{tag}</MultiCombobox.Option>)}
      </MultiCombobox.Content>
    </MultiCombobox>
  );
}

/** Opens the films that you gave this tag. */
export const tagLink = (tag: string) => `/watched?tag=${encodeURIComponent(tag)}`;

/** Films that we asked about and got no answer for yet. */
const asked = new Set<string>();

/** Looks up the posters and directors that we do not have yet. */
export function useDetails(ids: string[]) {
  const { film, addDetails } = useStore();
  const need = [...new Set(ids)].filter((id) => { const f = film(id); return f && needsDetails(f); }).join();
  useEffect(() => {
    for (const id of need.split(',')) {
      if (!id || asked.has(id)) continue;
      asked.add(id);
      // A film that fails stays on the list, so that we do not ask again and again. Pages work without posters.
      addDetails(id).then(() => asked.delete(id), () => undefined);
    }
  }, [need]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Looks up the details that these films lack, one film at a time, while the page is open.
 * The Films page uses it so that its filters cover films added before we kept genres and the rest.
 */
export function useAllDetails(ids: string[]) {
  const { film, addDetails } = useStore();
  const need = ids.filter((id) => { const f = film(id); return f && needsDetails(f) && !asked.has(id); }).join();
  useEffect(() => {
    let stop = false;
    void (async () => {
      for (const id of need.split(',')) {
        if (stop) return;
        if (!id || asked.has(id)) continue;
        // Asked once per visit, even when it works: TMDB may have nothing more to give, and asking again would never end.
        asked.add(id);
        await addDetails(id).catch(() => undefined);
      }
    })();
    return () => { stop = true; };
  }, [need]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function Poster({ film }: { film: Film }) {
  if (!film.poster) return null;
  return <img className="poster" src={posterUrl(film.poster)} srcSet={`${posterUrl(film.poster, 342)} 2x`} width={120} height={180} alt={`Poster for ${film.title}`} />;
}

export function NotFound({ what }: { what: string }) {
  useTitle('Not found');
  return (
    <div className="stack">
      <h1 className="h1">{what} was not found</h1>
      <div><LinkButton to="/" label="Back to discussions" variant="outline" /></div>
    </div>
  );
}
