import { Button, Checkbox, Chip, SearchInput, Select, useToast } from '@tangible/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LinkButton, useAllDetails, useAct, useDetails, useFocusRescue, useTitle } from '../components';
import { fold } from '../search';
import { parseCsv } from '../csv';
import { cleanTags, useStore } from '../store';
import { posterUrl } from '../tmdb';
import type { Film } from '../types';

import { watchedFilms, watchedOrders } from '../watched';
import './Watched.css';

export function Watched() {
  useTitle('Films watched');
  const { data, myTags, importLogs } = useStore();
  const { busy, act } = useAct('The import did not finish. Try again.');
  const { toast } = useToast();
  const file = useRef<HTMLInputElement>(null);

  const [params, setParams] = useSearchParams();
  const [showTags, setShowTags] = useState(false);
  const [search, setSearch] = useState('');
  const tags = myTags();
  const selected = params.getAll('tag');
  const order = params.get('sort') || 'watched';
  const choices = tags.filter(tag => fold(tag).includes(fold(search)));
  const films = useMemo(() => watchedFilms(data.films, data.logs, params.getAll('tag'), order),
    [data.films, data.logs, params, order]);
  useAllDetails(order === 'short' || order === 'long' ? films.map(f => f.id) : []);

  const setTags = (values: string[]) => {
    const next = new URLSearchParams(params);
    next.delete('tag');
    for (const tag of values) next.append('tag', tag);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const toggle = (tag: string) => {
    setTags(selected.includes(tag) ? selected.filter(t => t !== tag) : [...selected, tag]);
  };

  /** Reads diary.csv, watched.csv or reviews.csv from a Letterboxd export. Ratings are ignored on purpose. */
  const importFile = async (f: File) => {
    const rows = parseCsv(await f.text()).flatMap((r) => {
      const date = r['Watched Date'] || r.Date;
      const year = Number(r.Year);
      return r.Name && year && /^\d{4}-\d\d-\d\d$/.test(date ?? '') ? [{ title: r.Name, year, date, note: r.Review ?? '', tags: cleanTags((r.Tags ?? '').split(',')) }] : [];
    });
    if (!rows.length) {
      toast({ stripe: true, theme: 'danger', title: 'No films found', description: 'Choose diary.csv or watched.csv from your Letterboxd export.' });
      return;
    }
    await act(async () => {
      const added = await importLogs(rows);
      toast({ stripe: true, theme: 'success', title: added ? 'Films added' : 'These films are already here' });
    });
  };

  const rescue = useFocusRescue();
  const toolbar = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const filterButton = () => toolbar.current?.querySelector('[data-tag-filter]');
  /** After a chip goes: the chip that took its place, the one before it, else Filter by tag. */
  const afterChip = (index: number) => () => {
    const left = [...summary.current?.querySelectorAll('.tui-chip button') ?? []];
    return [left[index], left[index - 1], filterButton()];
  };

  return (
    <div className="watched-page stack">
      <h1 className="h1 browse-title">Films watched</h1>
      <div className="watched-toolbar" ref={toolbar}>
        <Select value={order} aria-label="Sort films" onValueChange={value => {
          const next = new URLSearchParams(params);
          next.set('sort', String(value));
          setParams(next, { replace: true, preventScrollReset: true });
        }}>
          <Select.Trigger />
          <Select.Content>
            {Object.entries(watchedOrders).map(([key, label]) => (
              <Select.Option key={key} value={key}>{label}</Select.Option>
            ))}
          </Select.Content>
        </Select>
        <Button variant="outline" label="Filter by tag" leftIconName="filter-lines" data-tag-filter
          aria-expanded={showTags} onClick={() => setShowTags(!showTags)} />
        <LinkButton to="/log" leftIconName="plus" label="Log a film" />
      </div>
      {showTags && (
        <section className="watched-tags stack-sm" aria-label="Filter by tag">
          <SearchInput aria-label="Search tags" placeholder="Search tags" value={search} onValueChange={setSearch}
            onKeyDown={e => {
              if (e.key === 'Escape') { rescue(() => [filterButton()]); setShowTags(false); }
              if (e.key === 'Enter' && search.trim()) {
                const match = choices.find(t => fold(t) === fold(search)) ?? choices[0];
                if (match && !selected.includes(match)) setTags([...selected, match]);
                setSearch('');
              }
            }} />
          <div className="row">
            {choices.map(tag => <Checkbox key={tag} label={tag} checked={selected.includes(tag)}
              onCheckedChange={() => { toggle(tag); setSearch(''); }} />)}
            {!choices.length && <p>{tags.length ? 'No matching tags.' : 'Add tags when logging a film to filter by them here.'}</p>}
          </div>
        </section>
      )}
      <div className="row watched-summary" ref={summary}>
        <span role="status">{films.length} {films.length === 1 ? 'film' : 'films'}</span>
        {selected.map((tag, i) => <Chip key={tag} size="sm" onRemove={() => { rescue(afterChip(i)); toggle(tag); }}
          removeLabel={`Remove ${tag}`}>{tag}</Chip>)}
        {selected.length > 0 && <Button variant="link" size="sm" label="Clear filters" onClick={() => { rescue(() => [filterButton()]); setTags([]); }} />}
      </div>
      {!films.length && <p>{selected.length ? 'No films match all selected tags.' : 'No films yet.'}</p>}
      <ul className="poster-grid">{films.map(f => <Tile key={f.id} film={f} />)}</ul>
      <div className="watched-import">
        <Button variant="outline" leftIconName="upload" label="Import from Letterboxd" loading={busy} onClick={() => file.current?.click()} />
        <input
          ref={file} type="file" accept=".csv,text/csv" hidden aria-label="Letterboxd CSV file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }}
        />
      </div>
    </div>
  );
}

function Tile({ film: f }: { film: Film }) {
  const ref = useRef<HTMLLIElement>(null);
  const [near, setNear] = useState(false);
  // An import can add hundreds of films. We look up a poster only when its place comes near the screen.
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); watch.disconnect(); } }, { rootMargin: '400px' });
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  useDetails(near ? [f.id] : []);
  const name = `${f.title} (${f.year})`;
  return (
    <li ref={ref}>
      <Link to={`/film/${f.id}?logs=1`} title={name}>
        {f.poster ? <img src={posterUrl(f.poster)} srcSet={`${posterUrl(f.poster, 342)} 2x`} width={185} height={278} alt={name} loading="lazy" /> : name}
      </Link>
    </li>
  );
}
