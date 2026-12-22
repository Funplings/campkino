import { Avatar, Button, Card, Chip, Combobox, DataTable, Icon, Pager, TextInput, useToast, type ButtonProps, type DataTableProps } from '@tangible/ui';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useHref, useLinkClickHandler } from 'react-router-dom';
import { usePhone } from './usePhone';
import { NAME } from './name';
import { ago, cleanTags, dateTime, sameFilm, useStore } from './store';
import { posterUrl, useTmdbSearch } from './tmdb';
import { needsDetails, type Film, type Thread } from './types';

export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} — ${NAME}`; }, [title]);
}

/** Runs something that can fail on the server. Keeps the form as it is and says so when it fails. */
export function useAct(failure = 'This was not saved. Try again.') {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await job(); } catch (e) { console.error(e); toast({ theme: 'danger', title: failure }); }
    setBusy(false);
  };
  return { busy, act };
}

/** Internal anchors must go through the router for Back to trigger draft protection. */
export function LinkButton({ to, ...props }: { to: string } & Pick<ButtonProps, 'label' | 'leftIconName' | 'variant' | 'size' | 'theme'>) {
  return <Button {...props} href={useHref(to)} onClick={useLinkClickHandler(to)} />;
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

export function FilmLinks({ ids }: { ids: string[] }) {
  const { filmName } = useStore();
  return <>{ids.map((id, i) => <span key={id}>{i > 0 && ' + '}<Link to={`/film/${id}`}>{filmName(id)}</Link></span>)}</>;
}

/** Keep marked titles out of every list, including link text for screen readers. */
export function ThreadLink({ thread, className }: { thread: Thread; className?: string }) {
  return (
    <Link to={`/discussion/${thread.id}`} className={className}>
      {thread.titleSpoiler ? 'Title hidden (spoilers)' : thread.title}
    </Link>
  );
}

const MAX_POSTERS = 3;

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
  useDetails(films ? threads.flatMap((t) => t.filmIds) : []);
  // The same width in every row, so that the titles line up.
  const posters = films ? Math.min(MAX_POSTERS, Math.max(1, ...threads.map((t) => t.filmIds.length))) : 0;
  const columns = useMemo<DataTableProps<Thread>['columns']>(() => [
    {
      id: 'title', header: 'Discussion', enableSorting: false,
      cell: ({ row: { original: t } }) => (
        <div className="thread-cell">
          {posters > 0 && (
            // The film names below are the same links, so these are for the mouse only.
            <div className="thread-posters" style={{ '--posters': posters } as CSSProperties} aria-hidden>
              {t.filmIds.slice(0, MAX_POSTERS).map((id) => {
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
            {films && !phone && <div className="thread-films"><FilmLinks ids={t.filmIds} /></div>}
            <ThreadLink thread={t} className="thread-title" />
            <div className="meta thread-author">
              <MemberLink id={t.posts[0].authorId} avatar />
              {phone && !films ? <ThreadDate at={t.posts[0].at} /> : <span className="thread-date">{dateTime(t.posts[0].at)}</span>}
            </div>
            {films && phone && <div className="meta thread-films"><FilmLinks ids={t.filmIds} /></div>}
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
        getRowId={(t) => t.id} initialPageSize={50} renderPagination={() => null}
      />
    </>
  );
}

/** Case- and accent-insensitive, so "cleo" finds "Cléo". */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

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
      {...aria} disabled={busy} value={value ?? ''} inputValue={text} clearable placeholder="Search for a film"
      filterMode="when-searching" onQueryChange={setQuery}
      // Editing the text drops the old choice, so the form never saves a film the field doesn't show.
      onInputChange={(v) => { setText(v); if (value && v !== filmName(value)) onChange(undefined); }}
      onValueChange={(v) => { if (v === undefined || v === '') { onChange(undefined); setText(''); } else pick(String(v)); }}
    >
      <Combobox.Content>
        {options.map((o) => <Combobox.Option key={o.id} value={o.id} textValue={o.label}>{o.label}</Combobox.Option>)}
        {status && <Combobox.Option value="__status" disabled>{status}</Combobox.Option>}
      </Combobox.Content>
    </Combobox>
  );
}

/** Enter adds a tag. Save also includes any text still in the field. */
export function TagsInput({ tags, onTags, text, onText, ...aria }: PickerAria & {
  tags: string[]; onTags: (tags: string[]) => void; text: string; onText: (text: string) => void;
}) {
  const { myTags } = useStore();
  const list = useId();
  const [show, setShow] = useState(false);
  const [active, setActive] = useState(-1);
  const query = fold(text);
  const suggestions = show && query && tags.length < 30
    ? myTags()
      .filter(tag => !tags.includes(tag) && fold(tag).includes(query))
      .sort((a, b) => Number(fold(b).startsWith(query)) - Number(fold(a).startsWith(query)))
      .slice(0, 6)
    : [];
  const close = () => { setShow(false); setActive(-1); };
  const add = (tag: string) => {
    onTags(cleanTags([...tags, tag]));
    onText('');
    close();
  };
  return (
    <div className="stack-sm">
      {tags.length > 0 && (
        <div className="row">
          {tags.map((t) => <Chip key={t} removeLabel={`Remove ${t}`} onRemove={() => onTags(tags.filter((x) => x !== t))}>{t}</Chip>)}
        </div>
      )}
      <div className="tag-entry">
        <TextInput
          {...aria} value={text} autoComplete="off" maxLength={50} disabled={tags.length >= 30}
          role="combobox" aria-autocomplete="list" aria-expanded={!!suggestions.length}
          aria-controls={suggestions.length ? list : undefined}
          aria-activedescendant={suggestions[active] ? `${list}-${active}` : undefined}
          onFocus={() => setShow(true)} onClick={() => setShow(true)} onBlur={close}
          onChange={(e) => { onText(e.target.value); setActive(-1); setShow(true); }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') { e.preventDefault(); add(suggestions[active] ?? text); }
            if (e.key === 'Escape') close();
            if (e.key === 'Backspace' && !text) { onTags(tags.slice(0, -1)); close(); }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setShow(true);
              setActive(e.key === 'ArrowDown' ? Math.min(active + 1, suggestions.length - 1) : Math.max(-1, active - 1));
            }
          }}
        />
        {!!suggestions.length && <div className="tag-suggestions" id={list} role="listbox" aria-label="Your tags">
          {suggestions.map((tag, i) => (
            <button key={tag} type="button" role="option" tabIndex={-1} id={`${list}-${i}`} aria-selected={active === i}
              onMouseDown={e => e.preventDefault()} onClick={() => add(tag)}>{tag}</button>
          ))}
        </div>}
      </div>
    </div>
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
