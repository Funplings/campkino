-- Reserve metadata without granting post editing or changing how bodies render.
alter table public.posts
  add column edited_at timestamptz,
  add column deleted_at timestamptz,
  add column body_format text;

-- Keep private settings out of public member profiles. No settings or roles
-- are assigned until a feature needs them.
create table private.member_preferences (
  member_id uuid primary key references public.members on delete cascade,
  time_zone text,
  notification_preferences jsonb check (jsonb_typeof(notification_preferences) = 'object')
);
create table private.member_roles (
  member_id uuid references public.members on delete cascade,
  role text check (role = lower(trim(role)) and role not in ('', 'owner')),
  primary key (member_id, role)
);
revoke all on private.member_preferences, private.member_roles from public, anon, authenticated;
alter table private.member_preferences enable row level security;
alter table private.member_roles enable row level security;

-- One ordered read interface. Retain the current profile editor, foreign keys,
-- unique picks and empty slots until lists longer than four are needed.
create view public.member_favorites with (security_invoker = true) as
  select m.id as member_id, pick.position, pick.film_id
  from public.members m cross join lateral
    unnest(array[m.favorite_1,m.favorite_2,m.favorite_3,m.favorite_4])
    with ordinality as pick(film_id, position)
  where pick.film_id is not null;
revoke all on public.member_favorites from public, anon, authenticated;
grant select on public.member_favorites to authenticated;
notify pgrst, 'reload schema';
