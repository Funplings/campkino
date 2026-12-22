-- TMDB movie and TV identifiers are different namespaces. Only movies are imported.
alter table public.films add column kind text not null default 'movie' check (kind in ('movie','tv')),
  drop constraint films_tmdb_id_key, add unique(kind,tmdb_id);
create or replace function public.import_viewings(entries jsonb, file_kind text, total_rows int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  batch uuid;
  e record;
  film uuid;
  viewing uuid;
  added int := 0;
begin
  if not private.is_member() then raise exception 'Only members can import'; end if;
  if jsonb_array_length(entries) > total_rows then raise exception 'Incorrect import size'; end if;
  -- Serialize simultaneous imports for the same member.
  perform 1 from public.members where id = me for update;
  insert into public.imports(file_kind, row_count) values (file_kind, total_rows) returning id into batch;
  for e in select * from jsonb_to_recordset(entries) as x (
    date date, note text, tags text[], tmdb_id int, letterboxd_uri text, logged_on date
  ) loop
    if file_kind = 'watched' then e.date := null; end if;
    if e.tmdb_id is null then raise exception 'A verified TMDB ID is required'; end if;
    select id into film from public.films where kind = 'movie' and tmdb_id = e.tmdb_id;
    if film is null then
      insert into public.films(title, year, tmdb_id)
        select title, year, tmdb_id from public.import_candidates where tmdb_id = e.tmdb_id
        on conflict (kind,tmdb_id) do nothing;
      select id into film from public.films where kind = 'movie' and tmdb_id = e.tmdb_id;
      if film is null then raise exception 'Unverified TMDB film'; end if;
    end if;
    continue when exists (
      select from public.viewings v where v.member_id = me and v.film_id = film
        and (file_kind = 'watched' or v.seen_on is not distinct from e.date)
    );
    insert into public.viewings(film_id, seen_on, import_id) values (film, e.date, batch) returning id into viewing;
    insert into public.import_details(viewing_id, letterboxd_uri, logged_on)
      values (viewing, nullif(trim(e.letterboxd_uri), ''), e.logged_on);
    if trim(coalesce(e.note, '')) <> '' or cardinality(e.tags) > 0 then
      insert into public.private_notes(viewing_id, body, tags)
        values (viewing, trim(coalesce(e.note, '')), coalesce(e.tags, '{}'));
    end if;
    added := added + 1;
  end loop;
  update public.imports set added_count = added where id = batch;
  return added;
end $$;

create table public.people (
  id uuid primary key default gen_random_uuid(),
  tmdb_id integer unique not null check (tmdb_id > 0),
  name text not null check (length(trim(name)) > 0),
  profile text,
  created_at timestamptz not null default now(),
  tmdb_at timestamptz not null default now()
);
create table public.film_credits (
  film_id uuid references public.films on delete cascade,
  person_id uuid not null references public.people on delete restrict,
  kind text not null check (kind in ('cast','crew')),
  role text not null,
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  primary key (film_id, kind, position)
);
create index credits_person on public.film_credits(person_id, film_id);
create table public.genres (
  tmdb_id integer primary key check (tmdb_id > 0),
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.people enable row level security;
alter table public.film_credits enable row level security;
alter table public.genres enable row level security;
revoke all on public.people, public.film_credits, public.genres from public, anon, authenticated;
grant select on public.people, public.film_credits, public.genres to authenticated, service_role;
create policy "Members see people" on public.people for select to authenticated using ((select private.is_member()));
create policy "Members see credits" on public.film_credits for select to authenticated using ((select private.is_member()));
create policy "Members see genres" on public.genres for select to authenticated using ((select private.is_member()));

alter table public.films
  add column tmdb_checked_at timestamptz,
  add column genre_ids integer[],
  add column country_codes text[],
  add column language_code text,
  add column legacy_facts jsonb;
-- An old failed lookup was stamped even when it found no TMDB ID.
update public.films set tmdb_checked_at = tmdb_at,
  tmdb_at = case when tmdb_id is not null then tmdb_at end,
  legacy_facts = jsonb_strip_nulls(jsonb_build_object('director',director,'cast',top_cast,
    'genres',genres,'country',country,'language',language));
alter table public.films drop column director, drop column top_cast, drop column genres,
  drop column country, drop column language;

-- The catalog needs only a short cast and the featured crew. All credits remain queryable.
create view public.film_catalog with (security_invoker = true) as
select f.*,
  (select array_agg(g.name order by item.ord) from unnest(f.genre_ids) with ordinality as item(id,ord)
    join public.genres g on g.tmdb_id = item.id) as genre_names,
  (select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'profile',p.profile,
    'kind',c.kind,'role',c.role) order by c.kind, c.position)
   from public.film_credits c join public.people p on p.id=c.person_id
   where c.film_id=f.id and ((c.kind='cast' and c.position < 10)
     or (c.kind='crew' and c.role in ('Director','Writer','Screenplay')))) as credits
from public.films f where f.kind='movie';
revoke all on public.film_catalog from public, anon, authenticated;
grant select on public.film_catalog to authenticated, service_role;

-- Commit the movie and its complete credit list together. Only the film service can call this.
create function public.store_tmdb_film(movie jsonb, contributor uuid, existing uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
  copied_at timestamptz := clock_timestamp();
  tid integer := (movie->>'tmdb_id')::integer;
begin
  if not exists (select from public.members where id=contributor and active) then raise exception 'Member required'; end if;
  if existing is not null then
    select id into strict target from public.films where id=existing and kind='movie' and (tmdb_id is null or tmdb_id=tid) for update;
  else
    insert into public.films(title,year,tmdb_id,added_by)
      values (movie->>'title',(movie->>'year')::integer,tid,contributor)
      on conflict (kind,tmdb_id) do update set tmdb_id=excluded.tmdb_id returning id into target;
  end if;
  update public.films set tmdb_id=tid, tmdb_at=copied_at, tmdb_checked_at=copied_at, legacy_facts=null,
    poster=movie->>'poster', runtime=(movie->>'runtime')::int,
    genre_ids=array(select jsonb_array_elements_text(movie->'genre_ids')::int),
    country_codes=array(select jsonb_array_elements_text(movie->'country_codes')),
    language_code=movie->>'language_code'
  where id=target;
  insert into public.genres(tmdb_id,name)
    select distinct on (id) id,name from jsonb_to_recordset(movie->'genre_labels') g(id int,name text) order by id
    on conflict (tmdb_id) do update set name=excluded.name;
  insert into public.people(tmdb_id,name,profile,tmdb_at)
    select distinct on (id) id,name,profile,copied_at
    from jsonb_to_recordset(movie->'credits') c(id int,name text,profile text)
    order by id,profile nulls last
    on conflict (tmdb_id) do update set name=excluded.name, profile=excluded.profile, tmdb_at=excluded.tmdb_at;
  delete from public.film_credits where film_id=target;
  insert into public.film_credits(film_id,person_id,kind,role,position)
    select target,p.id,c.kind,c.role,c.pos
    from jsonb_to_recordset(movie->'credits') c(id int,kind text,role text,pos int)
    join public.people p on p.tmdb_id=c.id;
  return target;
end $$;
revoke all on function public.store_tmdb_film(jsonb,uuid,uuid) from public, anon, authenticated;
grant execute on function public.store_tmdb_film(jsonb,uuid,uuid) to service_role;

-- Clear expiring facts before six months even when no one opens the film.
-- Retain catalog identities, historical success times and all member content.
create function private.expire_tmdb() returns void
language plpgsql security definer set search_path = '' as $$
begin
  with expired as (
    update public.films set poster=null, runtime=null, country_codes=null, language_code=null,
      genre_ids=null, legacy_facts=null
    where (tmdb_at < now() - interval '5 months' or (tmdb_at is null and legacy_facts is not null))
      and (genre_ids is not null or legacy_facts is not null or poster is not null or runtime is not null)
    returning id
  )
  delete from public.film_credits c using expired e where c.film_id=e.id;
  update public.people set profile=null where tmdb_at < now() - interval '5 months' and profile is not null;
  delete from public.import_candidates where created_at < now() - interval '7 days';
end $$;
revoke all on function private.expire_tmdb() from public, anon, authenticated;
select cron.schedule('expire-tmdb-copies','23 3 * * *','select private.expire_tmdb()');
notify pgrst, 'reload schema';
