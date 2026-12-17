import { Avatar, Button, Card, Chip, Combobox, DataTable, TextInput, useToast, type DataTableProps } from '@tangible/ui';
import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { NAME } from './name';
import { ago, cleanTags, dateTime, sameFilm, useStore } from './store';
import { posterUrl, useTmdbSearch } from './tmdb';
import { needsDetails, type Film, type Thread } from './types';

export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} · ${NAME}`; }, [title]);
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

const MAX_POSTERS = 3;

/** The plain list from the old message boards. */
export function ThreadTable({ threads, label, films = true, empty }: { threads: Thread[]; label: string; films?: boolean; empty?: ReactNode }) {
  const { lastPost, film } = useStore();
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
            <Link to={`/discussion/${t.id}`} className="thread-title">{t.title}</Link>
            <div className="meta">by <MemberLink id={t.posts[0].authorId} /> » {dateTime(t.posts[0].at)}</div>
            {films && <div className="meta"><FilmLinks ids={t.filmIds} /></div>}
            <div className="meta thread-cell__mobile">
              {t.posts.length - 1} {t.posts.length === 2 ? 'reply' : 'replies'} · {ago(lastPost(t))}
            </div>
          </div>
        </div>
      ),
    },
    { id: 'replies', header: 'Replies', enableSorting: false, cell: ({ row }) => row.original.posts.length - 1 },
    { id: 'latest', header: 'Latest post', enableSorting: false, cell: ({ row }) => <span className="nowrap">{ago(lastPost(row.original))}</span> },
  ], [films, lastPost, film, posters]);

  if (threads.length === 0) return <div className="empty">{empty ?? 'No discussions yet.'}</div>;
  return (
    <DataTable
      className="threads" aria-label={label} data={threads} columns={columns}
      getRowId={(t) => t.id} initialPageSize={50} renderPagination={() => null}
    />
  );
}

/** Case- and accent-insensitive, so "cleo" finds "Cléo". */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const TMDB = 'tmdb:';

/** Tangible's comboboxes leave filtering to the app. Films on our list come first, then the rest of TMDB. */
export function useFilmOptions(query: string) {
  const { data, filmName, addTmdbFilm } = useStore();
  const { films: found, pending, failed } = useTmdbSearch(query);
  const ours = useMemo(() => {
    const q = fold(query);
    const key = (title: string) => fold(title).replace(/^the /, '');
    const starts = (title: string) => key(title).startsWith(q) || fold(title).startsWith(q);
    return data.films
      .filter((f) => fold(filmName(f.id)).includes(q))
      .sort((x, y) => Number(starts(y.title)) - Number(starts(x.title)) || key(x.title).localeCompare(key(y.title)))
      .map((f) => ({ id: f.id, label: filmName(f.id) }));
  }, [data.films, filmName, query]);

  const options = [...ours];
  for (const t of found) {
    const known = sameFilm(data.films, t);
    const id = known?.id ?? `${TMDB}${t.tmdbId}`;
    if (!options.some((o) => o.id === id)) options.push({ id, label: known ? filmName(known.id) : `${t.title} (${t.year})` });
  }
  /** Turns a chosen option into one of our films. */
  const choose = async (id: string) => (id.startsWith(TMDB) ? addTmdbFilm(Number(id.slice(TMDB.length))) : id);
  const status = pending ? 'Searching…' : failed ? 'The full film list is not available now' : options.length ? undefined : 'No films found';
  return { options, choose, status };
}

/** The search bar in the header. It suggests films as you type. Enter shows all the results, discussions too. */
export function SiteSearch() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const q = text.trim();
  const { options, status } = useFilmOptions(q);
  const films = q ? options.slice(0, 6) : [];
  const go = (v: string) => {
    setOpen(false);
    if (v === 'all') { navigate(`/search?q=${encodeURIComponent(q)}`); return; }
    setText('');
    const [kind, id] = [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)];
    navigate(kind === 'tmdb' ? `/tmdb/${id}` : `/film/${id}`);
  };
  return (
    <div
      className="site-search"
      // In case no option is chosen, Enter still shows all the results.
      onKeyDownCapture={(e) => {
        const input = e.target as HTMLInputElement;
        if (e.key === 'Enter' && q && !input.getAttribute('aria-activedescendant')) { e.preventDefault(); go('all'); }
      }}
    >
      <Combobox
        aria-label="Search films and discussions" placeholder="Search films and discussions"
        value="" inputValue={text} openOnFocus={false} open={open && !!q} onOpenChange={setOpen}
        onInputChange={(v) => { setText(v); setOpen(!!v.trim()); }}
        onValueChange={(v) => v && go(String(v))}
      >
        <Combobox.Content>
          {/* First, because the first option is chosen when you press Enter. */}
          <Combobox.Option value="all" textValue={`All results for ${q}`}><span className="search-hint">All results for “{q}”</span></Combobox.Option>
          {films.map((o) => <Combobox.Option key={o.id} value={o.id.startsWith(TMDB) ? o.id : `film:${o.id}`} textValue={o.label}>{o.label}</Combobox.Option>)}
          {status && !films.length && <Combobox.Option value="__status" disabled>{status}</Combobox.Option>}
        </Combobox.Content>
      </Combobox>
    </div>
  );
}

type PickerAria = { id?: string; 'aria-labelledby'?: string; 'aria-describedby'?: string };

export function FilmCombobox({ value, onChange, ...aria }: PickerAria & { value?: string; onChange: (id: string | undefined) => void }) {
  const { filmName } = useStore();
  const [text, setText] = useState(value ? filmName(value) : '');
  const [query, setQuery] = useState('');
  const { options, choose, status } = useFilmOptions(query);
  const { act } = useAct('This film was not added. Try again.');
  const pick = (id: string) => {
    setText(options.find((o) => o.id === id)?.label ?? '');
    void act(async () => {
      try { onChange(await choose(id)); } catch (e) { onChange(undefined); setText(''); throw e; }
    });
  };
  return (
    <Combobox
      {...aria} value={value ?? ''} inputValue={text} clearable placeholder="Search for a film"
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

/** A comma or Enter adds a tag. `text` is the tag that is not added yet: the form saves it too. */
export function TagsInput({ tags, onTags, text, onText, ...aria }: PickerAria & {
  tags: string[]; onTags: (tags: string[]) => void; text: string; onText: (text: string) => void;
}) {
  const { myTags } = useStore();
  const list = useId();
  const add = (more: string) => { onTags(cleanTags([...tags, more])); onText(''); };
  return (
    <div className="stack-sm">
      {tags.length > 0 && (
        <div className="row">
          {tags.map((t) => <Chip key={t} removeLabel={`Remove ${t}`} onRemove={() => onTags(tags.filter((x) => x !== t))}>{t}</Chip>)}
        </div>
      )}
      <TextInput
        {...aria} value={text} list={list} autoComplete="off"
        onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : onText(e.target.value))}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          // Enter never saves the form from here: it is too easy to press it one time too many.
          if (e.key === 'Enter') { e.preventDefault(); add(text); }
          if (e.key === 'Backspace' && !text) onTags(tags.slice(0, -1));
        }}
      />
      <datalist id={list}>{myTags().filter((t) => !tags.includes(t)).map((t) => <option key={t} value={t} />)}</datalist>
    </div>
  );
}

/** Opens the films that you gave this tag. */
export const tagLink = (tag: string) => `#/watched?tag=${encodeURIComponent(tag)}`;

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
      <div><Button href="#/" label="Back to discussions" variant="outline" /></div>
    </div>
  );
}
