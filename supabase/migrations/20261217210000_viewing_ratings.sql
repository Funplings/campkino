-- A score belongs to one viewing. Existing film scores have no watch date.
alter table public.viewings add column score smallint check (score between 1 and 10);
grant update (score) on public.viewings to authenticated;
drop function public.rate_film(uuid, integer);
alter table public.film_ratings rename to legacy_film_ratings;
revoke insert (film_id, score), update (score) on public.legacy_film_ratings from authenticated;

-- Move each existing score once. Preserve unmatched scores without inventing logs.
with latest as (
  select distinct on (film_id, member_id) id, film_id, member_id
  from public.viewings
  order by film_id, member_id, seen_on desc, created_at desc, id desc
), moved as (
  update public.viewings v set score = r.score
  from latest l join public.legacy_film_ratings r using (film_id, member_id)
  where v.id = l.id
  returning v.member_id, v.film_id
)
delete from public.legacy_film_ratings r using moved m
where r.member_id = m.member_id and r.film_id = m.film_id;

-- Break same-day ties by creation time, never by last edit.
create index viewings_rated on public.viewings
  (film_id, member_id, seen_on desc, created_at desc, id desc) where score is not null;

create view public.film_ratings with (security_invoker = true) as
  select distinct on (film_id, member_id) film_id, member_id, score
  from (
    select film_id, member_id, score, seen_on, created_at, id
    from public.viewings where score is not null
    union all
    select film_id, member_id, score, null, null, null from public.legacy_film_ratings
  ) scores
  order by film_id, member_id, seen_on desc nulls last, created_at desc, id desc;
revoke all on public.film_ratings from public, anon, authenticated;
grant select on public.film_ratings to authenticated;

create or replace function public.save_rated_viewing(
  viewing_id uuid, film_id uuid, seen_on date, note text, tags text[], rating integer
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform public.save_viewing(viewing_id, film_id, seen_on, note, false, tags);
  update public.viewings v set score = rating where v.id = viewing_id;
  if rating is not null then
    delete from public.legacy_film_ratings r
      where r.member_id = auth.uid() and r.film_id = save_rated_viewing.film_id;
  end if;
end $$;
