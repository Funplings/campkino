create table public.watchlist (
  member_id uuid not null default auth.uid() references public.members(id) on delete cascade,
  film_id uuid not null references public.films(id) on delete cascade,
  saved_at timestamptz not null default clock_timestamp(),
  primary key (member_id, film_id)
);
alter table public.watchlist enable row level security;
revoke all on public.watchlist from public, anon, authenticated;
grant select, insert (film_id), delete on public.watchlist to authenticated;
create policy "Members manage only their own watchlist" on public.watchlist
  for all to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()))
  with check (member_id = (select auth.uid()) and (select private.is_member()));
