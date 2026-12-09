-- The film forum: tables, and the rules for who can read and write each row.
-- Rule of thumb: nobody reaches anything unless a grant AND a policy below say so.

create schema private;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------- tables

/* Only an invited email address can make an account. */
create table public.invites (
  email      text primary key check (email = lower(trim(email)) and email like '%_@_%' and length(email) <= 254),
  owner      boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.members (
  id        uuid primary key references auth.users on delete cascade,
  name      text not null check (name = trim(name) and length(name) between 1 and 40),
  bio       text not null default '' check (length(bio) <= 300),
  owner     boolean not null default false,  -- can invite people
  active    boolean not null default true,   -- set to false to shut someone out
  joined_at timestamptz not null default now()
);
create unique index members_name on public.members (lower(name));

/* Our own ids, so that threads survive if TMDB goes away. */
create table public.films (
  id       uuid primary key default gen_random_uuid(),
  title    text not null check (title = trim(title) and length(title) between 1 and 300),
  year     int not null check (year between 1870 and 2100),
  director text,
  poster   text,
  tmdb_id  int unique,
  tmdb_at  timestamptz,  -- when we last copied from TMDB, which allows 6 months
  added_by uuid default auth.uid() references public.members on delete set null
);
create index films_title on public.films (lower(title), year);
create unique index films_by_hand on public.films (lower(title), year) where tmdb_id is null;
create index films_added_by on public.films (added_by);

create table public.threads (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (title = trim(title) and length(title) between 1 and 200),
  author_id  uuid default auth.uid() references public.members on delete set null,
  created_at timestamptz not null default now()
);
create index threads_author on public.threads (author_id);

create table public.thread_films (
  thread_id uuid references public.threads on delete cascade,
  film_id   uuid references public.films on delete restrict,
  position  smallint not null default 0,
  primary key (thread_id, film_id)
);
create index thread_films_film on public.thread_films (film_id);

/* The first post of a thread opens it. */
create table public.posts (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references public.threads on delete cascade,
  author_id  uuid default auth.uid() references public.members on delete set null,
  body       text not null check (length(trim(body)) > 0 and length(body) <= 20000),
  reply_to   uuid,
  created_at timestamptz not null default now(),
  unique (id, thread_id),
  -- A reply always answers a post in the same thread.
  foreign key (reply_to, thread_id) references public.posts (id, thread_id) on delete set null (reply_to)
);
create index posts_thread on public.posts (thread_id, created_at);
create index posts_author on public.posts (author_id);
create index posts_reply on public.posts (reply_to, thread_id);

/* Diary entries. Members see who saw what, and when. */
create table public.viewings (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null default auth.uid() references public.members on delete cascade,
  film_id    uuid not null references public.films on delete restrict,
  seen_on    date not null check (seen_on >= '1890-01-01'),
  created_at timestamptz not null default now(),
  unique (id, member_id)
);
create index viewings_member on public.viewings (member_id, film_id, seen_on);
create index viewings_film on public.viewings (film_id);

/* Diary notes. They are in their own table because only the author can read them. */
create table public.private_notes (
  viewing_id uuid primary key,
  member_id  uuid not null default auth.uid(),
  body       text not null check (length(trim(body)) > 0 and length(body) <= 20000),
  -- You can only put a note on your own diary entry.
  foreign key (viewing_id, member_id) references public.viewings (id, member_id) on delete cascade
);
create index private_notes_member on public.private_notes (member_id);

/* "I want to talk about this." Members see it for 14 days. */
create table public.talk_flags (
  member_id  uuid not null default auth.uid() references public.members on delete cascade,
  film_id    uuid references public.films on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, film_id)
);
create index talk_flags_film on public.talk_flags (film_id);

-- ---------------------------------------------------------------- who is who

/* A password is no proof here: someone else could set one before the invited person signs in.
   The link that we email is the proof. */
create function private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.id = auth.uid() and m.active)
    and not coalesce(auth.jwt() -> 'amr' @> '[{"method":"password"}]', false)
$$;

create function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_member() and exists (select 1 from public.members m where m.id = auth.uid() and m.owner)
$$;

/* Refuses a new account when the email address has no invite. */
create function private.check_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.invites i where i.email = lower(new.email)) then
    raise exception 'This email address has no invite';
  end if;
  return new;
end $$;

create trigger check_invite before insert on auth.users
  for each row execute function private.check_invite();

/* Makes the profile for the person who signed in. */
create function public.join_site(name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  invite public.invites;
begin
  if coalesce(auth.jwt() -> 'amr' @> '[{"method":"password"}]', false) then
    raise exception 'Sign in with the link from your email';
  end if;
  select i.* into invite from public.invites i
    join auth.users u on lower(u.email) = i.email
    where u.id = auth.uid() and u.email_confirmed_at is not null;
  if invite.email is null then
    raise exception 'This email address has no invite';
  end if;
  insert into public.members (id, name, owner) values (auth.uid(), trim(join_site.name), invite.owner);
end $$;

-- ---------------------------------------------------------------- actions with more than one step

create function public.start_thread(thread_id uuid, title text, film_ids uuid[], body text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(cardinality(film_ids), 0) not between 1 and 10 then
    raise exception 'A thread needs 1 to 10 films';
  end if;
  insert into public.threads (id, title) values (start_thread.thread_id, trim(start_thread.title));
  insert into public.thread_films (thread_id, film_id, position)
    select start_thread.thread_id, f.id, f.n from unnest(film_ids) with ordinality as f (id, n);
  insert into public.posts (thread_id, body) values (start_thread.thread_id, trim(start_thread.body));
end $$;

/* The film with this title and year. Adds it if it is new. */
create function public.add_film(title text, year int) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  found_id uuid;
begin
  select f.id into found_id from public.films f
    where lower(f.title) = lower(trim(add_film.title)) and f.year = add_film.year
    order by f.tmdb_id nulls last limit 1;
  if found_id is null then
    insert into public.films (title, year) values (trim(add_film.title), add_film.year) returning id into found_id;
  end if;
  return found_id;
end $$;

create function public.save_viewing(viewing_id uuid, film_id uuid, seen_on date, note text, talk boolean) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.viewings (id, film_id, seen_on)
    values (save_viewing.viewing_id, save_viewing.film_id, save_viewing.seen_on)
    on conflict (id) do update set film_id = excluded.film_id, seen_on = excluded.seen_on;

  if trim(coalesce(note, '')) = '' then
    delete from public.private_notes n where n.viewing_id = save_viewing.viewing_id;
  else
    insert into public.private_notes (viewing_id, body) values (save_viewing.viewing_id, trim(note))
      on conflict on constraint private_notes_pkey do update set body = excluded.body;
  end if;

  delete from public.talk_flags t where t.member_id = auth.uid() and t.film_id = save_viewing.film_id;
  if talk then
    insert into public.talk_flags (film_id) values (save_viewing.film_id);
  end if;
end $$;

/* Adds diary entries that are not there yet: [{title, year, date, note}]. Returns how many were new. */
create function public.import_viewings(entries jsonb) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  e record;
  film uuid;
  viewing uuid;
  added int := 0;
begin
  if jsonb_array_length(entries) > 500 then
    raise exception 'Send 500 entries or fewer';
  end if;
  for e in select * from jsonb_to_recordset(entries) as x (title text, year int, date date, note text) loop
    film := public.add_film(e.title, e.year);
    continue when exists (
      select 1 from public.viewings v where v.member_id = auth.uid() and v.film_id = film and v.seen_on = e.date);
    insert into public.viewings (film_id, seen_on) values (film, e.date) returning id into viewing;
    if trim(coalesce(e.note, '')) <> '' then
      insert into public.private_notes (viewing_id, body) values (viewing, trim(e.note));
    end if;
    added := added + 1;
  end loop;
  return added;
end $$;

-- ---------------------------------------------------------------- grants: start from nothing

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_member(), private.is_owner() to authenticated;
grant execute on function
  public.join_site(text), public.start_thread(uuid, text, uuid[], text), public.add_film(text, int),
  public.save_viewing(uuid, uuid, date, text, boolean), public.import_viewings(jsonb)
  to authenticated;

-- Column lists stop people from setting the author, the time, or the owner flag themselves.
grant select on public.members, public.films, public.threads, public.thread_films, public.posts,
  public.viewings, public.private_notes, public.talk_flags, public.invites to authenticated;
grant update (name, bio) on public.members to authenticated;
grant insert (title, year) on public.films to authenticated;
grant insert (id, title) on public.threads to authenticated;
grant insert (thread_id, film_id, position) on public.thread_films to authenticated;
grant insert (id, thread_id, body, reply_to) on public.posts to authenticated;
grant insert (id, film_id, seen_on), update (film_id, seen_on), delete on public.viewings to authenticated;
grant insert (viewing_id, body), update (body), delete on public.private_notes to authenticated;
grant insert (film_id), delete on public.talk_flags to authenticated;
grant insert (email), delete on public.invites to authenticated;
-- The film service copies from TMDB.
grant select, insert, update on public.films to service_role;

-- ---------------------------------------------------------------- policies

alter table public.invites       enable row level security;
alter table public.members       enable row level security;
alter table public.films         enable row level security;
alter table public.threads       enable row level security;
alter table public.thread_films  enable row level security;
alter table public.posts         enable row level security;
alter table public.viewings      enable row level security;
alter table public.private_notes enable row level security;
alter table public.talk_flags    enable row level security;

create policy "Owners see invites"   on public.invites for select to authenticated using ((select private.is_owner()));
create policy "Owners invite people" on public.invites for insert to authenticated with check ((select private.is_owner()));
create policy "Owners take back invites" on public.invites for delete to authenticated using ((select private.is_owner()));

create policy "Members see members" on public.members for select to authenticated using ((select private.is_member()));
create policy "You change your own profile" on public.members for update to authenticated
  using (id = (select auth.uid()) and (select private.is_member())) with check (id = (select auth.uid()));

create policy "Members see films" on public.films for select to authenticated using ((select private.is_member()));
create policy "Members add films" on public.films for insert to authenticated
  with check (added_by = (select auth.uid()) and (select private.is_member()));

create policy "Members see threads" on public.threads for select to authenticated using ((select private.is_member()));
create policy "You start threads as yourself" on public.threads for insert to authenticated
  with check (author_id = (select auth.uid()) and (select private.is_member()));

create policy "Members see which films a thread is about" on public.thread_films for select to authenticated
  using ((select private.is_member()));
create policy "You choose the films for your own thread" on public.thread_films for insert to authenticated
  with check ((select private.is_member()) and exists (
    select 1 from public.threads t where t.id = thread_id and t.author_id = (select auth.uid())));

create policy "Members see posts" on public.posts for select to authenticated using ((select private.is_member()));
create policy "You post as yourself" on public.posts for insert to authenticated
  with check (author_id = (select auth.uid()) and (select private.is_member()));

create policy "Members see who saw a film" on public.viewings for select to authenticated using ((select private.is_member()));
create policy "You add to your own diary" on public.viewings for insert to authenticated
  with check (member_id = (select auth.uid()) and (select private.is_member()));
create policy "You change your own diary" on public.viewings for update to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member())) with check (member_id = (select auth.uid()));
create policy "You delete from your own diary" on public.viewings for delete to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()));

create policy "Only you read and write your notes" on public.private_notes for all to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()))
  with check (member_id = (select auth.uid()) and (select private.is_member()));

create policy "Members see who wants to talk, for 14 days" on public.talk_flags for select to authenticated
  using ((select private.is_member()) and (member_id = (select auth.uid()) or created_at > now() - interval '14 days'));
create policy "You flag as yourself" on public.talk_flags for insert to authenticated
  with check (member_id = (select auth.uid()) and (select private.is_member()));
create policy "You remove your own flag" on public.talk_flags for delete to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()));
