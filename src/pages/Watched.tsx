import { Button, Checkbox, Chip, SearchInput, Select } from '@tangible/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LinkButton, useAllDetails, useDetails, useFocusRescue, useTitle } from '../components';
import { fold } from '../search';
import { LetterboxdImport } from './LetterboxdImport';
import { useStore } from '../store';
import { posterUrl } from '../tmdb';
import type { Film } from '../types';

import { watchedFilms, watchedOrders } from '../watched';
import './Watched.css';

export function Watched() {
  useTitle('Films watched');
  const { data, myTags } = useStore();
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
      <LetterboxdImport />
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
