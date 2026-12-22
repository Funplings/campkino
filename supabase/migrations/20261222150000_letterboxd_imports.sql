-- A watch date is independent of both the Letterboxd log date and our insertion time.
alter table public.viewings alter column seen_on drop not null;
create table public.imports (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null default auth.uid() references public.members on delete cascade,
  source text not null default 'letterboxd' check (source = 'letterboxd'),
  file_kind text not null check (file_kind in ('diary', 'watched', 'reviews')),
  created_at timestamptz not null default now(),
  row_count int not null check (row_count > 0),
  added_count int not null default 0 check (added_count between 0 and row_count),
  undone_at timestamptz,
  unique (id, member_id)
);
create index imports_member on public.imports(member_id, created_at desc);
alter table public.viewings add column import_id uuid,
  add foreign key (import_id, member_id) references public.imports(id, member_id);
create index viewings_import on public.viewings(import_id) where import_id is not null;

-- Viewings are visible to other members. Keep potentially identifying diary URLs
-- and the original log date in a private one-to-one extension of each viewing.
create table public.import_details (
  viewing_id uuid primary key,
  member_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  letterboxd_uri text check (length(letterboxd_uri) <= 2048),
  logged_on date,
  foreign key (viewing_id, member_id) references public.viewings(id, member_id) on delete cascade
);
create index import_details_member on public.import_details(member_id, letterboxd_uri);
alter table public.imports enable row level security;
alter table public.import_details enable row level security;
revoke all on public.imports, public.import_details from public, anon, authenticated;
grant select on public.imports, public.import_details to authenticated;
create policy "Your import history" on public.imports for select to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()));
create policy "Your original log details" on public.import_details for select to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()));

-- Only the film service can register TMDB search results. Browsers can't assign
-- arbitrary TMDB IDs to shared films. No notes, member IDs or source URLs here.
create table public.import_candidates (
  tmdb_id int primary key check (tmdb_id > 0),
  title text not null,
  year int not null,
  created_at timestamptz not null default now()
);
alter table public.import_candidates enable row level security;
revoke all on public.import_candidates from public, anon, authenticated;
grant select, insert, update on public.import_candidates to service_role;

-- One call per file after matching. A failed row rolls the whole file back.
drop function public.import_viewings(jsonb);
drop function public.add_film(text, integer);
revoke insert on public.films from authenticated;
drop policy "Members add films" on public.films;
-- A NOT VALID check still runs on updates, including the next migration's
-- credit backfill. Enforce the ID on writes to that column on legacy installs.
do $$ begin
  if exists (select from public.films where tmdb_id is null or tmdb_id <= 0) then
    update public.films set tmdb_id = null where tmdb_id <= 0;
    create function private.require_film_tmdb_id() returns trigger
    language plpgsql set search_path = '' as $fn$
    begin
      if new.tmdb_id is null or new.tmdb_id <= 0 then
        raise exception 'A positive TMDB ID is required' using errcode = '23514';
      end if;
      return new;
    end $fn$;
    revoke all on function private.require_film_tmdb_id() from public, anon, authenticated;
    create trigger require_film_tmdb_id before insert or update of tmdb_id on public.films
      for each row execute function private.require_film_tmdb_id();
  else
    alter table public.films add constraint films_require_tmdb
      check (tmdb_id is not null and tmdb_id > 0);
    alter table public.films alter column tmdb_id set not null;
  end if;
end $$;

create function public.import_viewings(entries jsonb, file_kind text, total_rows int) returns int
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
    select id into film from public.films where tmdb_id = e.tmdb_id;
    if film is null then
      insert into public.films(title, year, tmdb_id)
        select title, year, tmdb_id from public.import_candidates where tmdb_id = e.tmdb_id
        on conflict (tmdb_id) do nothing;
      select id into film from public.films where tmdb_id = e.tmdb_id;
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

create function public.undo_import(batch uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare removed int;
begin
  if not private.is_member() then raise exception 'Only members can undo imports'; end if;
  update public.imports set undone_at = now()
    where id = batch and member_id = auth.uid() and undone_at is null;
  if not found then raise exception 'Import not available'; end if;
  delete from public.viewings where import_id = batch and member_id = auth.uid();
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke all on function public.import_viewings(jsonb,text,int), public.undo_import(uuid) from public, anon;
grant execute on function public.import_viewings(jsonb,text,int), public.undo_import(uuid) to authenticated;
notify pgrst, 'reload schema';
