-- One current score per member and film, independent of repeat viewings.
create table public.film_ratings (
  member_id uuid not null default auth.uid() references public.members(id) on delete cascade,
  film_id uuid not null references public.films(id) on delete cascade,
  score smallint not null check (score between 1 and 10),
  primary key (film_id, member_id)
);
alter table public.film_ratings enable row level security;
revoke all on public.film_ratings from public, anon, authenticated;
grant select, insert (film_id, score), update (score), delete on public.film_ratings to authenticated;

create policy "Members read scores" on public.film_ratings for select to authenticated
  using ((select private.is_member()));
create policy "Members manage their own scores" on public.film_ratings for all to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()))
  with check (member_id = (select auth.uid()) and (select private.is_member()));

-- A null score clears the rating. Zero is never stored.
create function public.rate_film(target uuid, rating integer) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if rating is null then
    delete from public.film_ratings where member_id = auth.uid() and film_id = target;
  else
    insert into public.film_ratings (film_id, score) values (target, rating)
      on conflict (film_id, member_id) do update set score = excluded.score;
  end if;
end $$;

-- Save both changes in one transaction only when the log form edited the score.
create function public.save_rated_viewing(viewing_id uuid, film_id uuid, seen_on date, note text, tags text[], rating integer)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform public.save_viewing(viewing_id, film_id, seen_on, note, false, tags);
  perform public.rate_film(film_id, rating);
end $$;
revoke all on function public.rate_film(uuid, integer), public.save_rated_viewing(uuid, uuid, date, text, text[], integer) from public, anon;
grant execute on function public.rate_film(uuid, integer), public.save_rated_viewing(uuid, uuid, date, text, text[], integer) to authenticated;
