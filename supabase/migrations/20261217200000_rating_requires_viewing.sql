-- Keep existing scores readable and clearable. New or changed scores require
-- a viewing, including the one just inserted by save_rated_viewing.
alter policy "Members manage their own scores" on public.film_ratings
  with check (
    member_id = (select auth.uid()) and (select private.is_member())
    and exists (
      select 1 from public.viewings v
      where v.member_id = film_ratings.member_id and v.film_id = film_ratings.film_id
    )
  );
