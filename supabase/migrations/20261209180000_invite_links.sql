-- Invite links: one-time links that members give to friends.
--   Owners make as many as they want. Each other member has a limit (3 by default).
--   A link works once, and stops after 30 days. A link from a member who was shut out stops too.
--   The site records who invited whom.

alter table public.members
  add column invited_by   uuid references public.members on delete set null,
  add column invite_limit int not null default 3 check (invite_limit between 0 and 1000);
create index members_invited_by on public.members (invited_by);

alter table public.invites
  add column made_by uuid default auth.uid() references public.members on delete set null;

create table public.invite_links (
  code       text primary key default replace(gen_random_uuid()::text, '-', ''),
  made_by    uuid not null default auth.uid() references public.members on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  used_by    uuid references public.members on delete set null,
  used_at    timestamptz  -- set when someone joins with the link. It stays set when that person leaves.
);
create index invite_links_made_by on public.invite_links (made_by);
create index invite_links_used_by on public.invite_links (used_by);

alter table public.invite_links enable row level security;
revoke all on public.invite_links from anon, authenticated;
grant select (code, made_by, created_at, expires_at, used_by, used_at), delete on public.invite_links to authenticated;
create policy "You see your links" on public.invite_links for select to authenticated
  using (made_by = (select auth.uid()) and (select private.is_member()));
create policy "You take back your unused links" on public.invite_links for delete to authenticated
  using (made_by = (select auth.uid()) and used_at is null and (select private.is_member()));

/* Makes invite links for the member who asks. Links that are used, or still open, count toward the limit. */
create function public.make_invite_links(how_many int default 1) returns setof public.invite_links
language plpgsql security definer set search_path = '' as $$
declare
  me public.members;
  counted int;
begin
  select m.* into me from public.members m where m.id = auth.uid() and m.active for update;
  if me.id is null then raise exception 'Only members can invite people'; end if;
  if how_many is null or how_many not between 1 and 20 then raise exception 'Make 1 to 20 links at a time'; end if;
  if not me.owner then
    select count(*) into counted from public.invite_links l
      where l.made_by = me.id and (l.used_at is not null or l.expires_at > now());
    if counted + how_many > me.invite_limit then raise exception 'You have no invite links left'; end if;
  end if;
  return query insert into public.invite_links (made_by) select me.id from generate_series(1, how_many) returning *;
end $$;

/*
 * Refuses a new email account without an invite: an invited address, or an open invite link
 * (the sign-in form sends the code). Then nobody can make the site email strangers.
 * Google checked the address itself, so a Google account is made, and join_site checks the invite.
 */
create or replace function private.check_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'provider', 'email') <> 'email' then return new; end if;
  if exists (select 1 from public.invites i where i.email = lower(new.email)) then return new; end if;
  if exists (select 1 from public.invite_links l join public.members m on m.id = l.made_by
             where l.code = new.raw_user_meta_data ->> 'invite' and l.used_at is null and l.expires_at > now() and m.active) then
    return new;
  end if;
  raise exception 'This email address has no invite';
end $$;

/* Makes the profile for the person who signed in: with an invited address, or with an invite link. */
drop function public.join_site(text);
create function public.join_site(name text, code text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  invite public.invites;
  link public.invite_links;
begin
  if coalesce(auth.jwt() -> 'amr' @> '[{"method":"password"}]', false) then
    raise exception 'Sign in with the link from your email';
  end if;
  if not exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null) then
    raise exception 'This email address has no invite';
  end if;
  select i.* into invite from public.invites i join auth.users u on lower(u.email) = i.email where u.id = auth.uid();
  if invite.email is not null then
    insert into public.members (id, name, owner, invited_by) values (auth.uid(), trim(join_site.name), invite.owner, invite.made_by);
    return;
  end if;
  if join_site.code is null then raise exception 'This email address has no invite'; end if;
  select l.* into link from public.invite_links l join public.members m on m.id = l.made_by
    where l.code = join_site.code and l.used_at is null and l.expires_at > now() and m.active
    for update of l;
  if link.code is null then raise exception 'This invite link does not work'; end if;
  insert into public.members (id, name, invited_by) values (auth.uid(), trim(join_site.name), link.made_by);
  update public.invite_links set used_by = auth.uid(), used_at = now() where invite_links.code = link.code;
end $$;

revoke all on function public.join_site(text, text), public.make_invite_links(int) from public, anon, authenticated;
grant execute on function public.join_site(text, text), public.make_invite_links(int) to authenticated;

/* Every night, removes accounts that signed in more than a day ago and never joined. */
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('remove-accounts-that-never-joined', '17 4 * * *', $$
  delete from auth.users u where u.created_at < now() - interval '1 day'
    and not exists (select 1 from public.members m where m.id = u.id)
$$);
