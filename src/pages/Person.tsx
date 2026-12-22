import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { DiscussionSections, NotFound, useTitle } from '../components';
import { useStore } from '../store';
import { must, supabase } from '../supabase';
import { profileUrl } from '../tmdb';
import type { Person } from '../types';
import './FilmBoard.css';

export function usePerson(id: string | null) {
  const { demo } = useStore();
  return useQuery({
    queryKey: ['person', id], enabled: !!id && !demo,
    queryFn: async () => {
      const result = await supabase.from('people').select('id,name,profile').eq('id', id).maybeSingle();
      if (result.error) throw result.error;
      return result.data as Person | null;
    },
  });
}

export function PersonPage() {
  const { id = '' } = useParams();
  const { data, lastPost, demo } = useStore();
  const person = usePerson(id);
  const credits = useQuery({
    queryKey: ['credits', id], enabled: !!person.data,
    queryFn: async () => must(supabase.from('film_credits').select('film_id,kind,role').eq('person_id', id).order('film_id')),
  });
  useTitle(person.data?.name ?? 'Person');
  if (person.isLoading) return <p role="status">Loading person…</p>;
  if (person.isError) return <p role="alert">Couldn’t load this person.</p>;
  if (!person.data || demo) return <NotFound what="This person" />;
  const { name, profile } = person.data;
  const threads = data.threads.filter(t => t.person?.id === id).sort((a, b) => lastPost(b) - lastPost(a));
  const roles = new Map<string, Set<string>>();
  for (const c of credits.data ?? []) {
    const jobs = roles.get(c.film_id) ?? new Set<string>();
    jobs.add(c.kind === 'cast' && c.role !== 'Cast' ? `As ${c.role}` : c.role);
    roles.set(c.film_id, jobs);
  }
  const films = data.films.filter(f => roles.has(f.id)).sort((a,b) => b.year - a.year);
  return (
    <article className="film-board stack">
      <header className="row">
        {profile && <img className="film-portrait" src={profileUrl(profile)} alt="" width={80} height={80} />}
        <h1>{name}</h1>
      </header>
      <div className="film-columns">
        <div className="stack">
          <DiscussionSections name={name} threads={threads} start={`/new?person=${id}`} />
        </div>
        <aside className="stack-sm">
          <h2>Credits in Camp Kino</h2>
          {credits.isError && <p role="alert">Couldn’t load credits.</p>}
          {credits.isSuccess && !films.length && <p>No current credits in the catalog.</p>}
          {films.map(f => <div key={f.id}>
            <Link to={`/film/${f.id}`}>{f.title} ({f.year})</Link>
            <p className="meta">{[...roles.get(f.id)!].join(', ')}</p>
          </div>)}
          <Link to={`/films?person=${encodeURIComponent(name)}`}>Search all films by name</Link>
        </aside>
      </div>
    </article>
  );
}
