-- Four ordered slots are saved atomically with the rest of the profile.
-- The existing member policies allow members to read profiles and edit only their own.
alter table public.members
  add column favorite_1 uuid references public.films(id) on delete set null,
  add column favorite_2 uuid references public.films(id) on delete set null,
  add column favorite_3 uuid references public.films(id) on delete set null,
  add column favorite_4 uuid references public.films(id) on delete set null,
  add constraint distinct_favorites check (
    favorite_1 <> favorite_2 and favorite_1 <> favorite_3 and favorite_1 <> favorite_4
    and favorite_2 <> favorite_3 and favorite_2 <> favorite_4 and favorite_3 <> favorite_4
  );

grant select (favorite_1, favorite_2, favorite_3, favorite_4),
      update (favorite_1, favorite_2, favorite_3, favorite_4)
  on public.members to authenticated;
notify pgrst, 'reload schema';
