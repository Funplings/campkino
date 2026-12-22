-- The sign-in page, Auth trigger and membership RPC share one registration policy.
create table private.registration (
  singleton boolean primary key default true check (singleton),
  open boolean not null default false
);
insert into private.registration default values;
revoke all on private.registration from public, anon, authenticated;

create function public.registration_allowed(code text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from private.registration r where r.open)
    or exists (
      select from public.invite_links l join public.members m on m.id = l.made_by
      where l.code = registration_allowed.code and l.used_at is null and l.expires_at > now() and m.active
    )
$$;
revoke all on function public.registration_allowed(text) from public;
grant execute on function public.registration_allowed(text) to anon, authenticated;

-- Applies to all providers. Existing users don't insert a new auth.users row.
create or replace function private.check_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.registration_allowed(new.raw_user_meta_data ->> 'invite') then
    raise exception 'Open a valid invite link to register';
  end if;
  return new;
end $$;

-- Keep historical email invites for reference. They no longer grant access or ownership.
revoke insert, delete on public.invites from authenticated;

create or replace function public.join_site(name text, code text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inviter uuid;
begin
  if coalesce(auth.jwt() -> 'amr' @> '[{"method":"password"}]', false) then
    raise exception 'Sign in with the link from your email';
  end if;
  if not exists (select from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null) then
    raise exception 'Confirm your email first';
  end if;
  select l.made_by into inviter from public.invite_links l join public.members m on m.id = l.made_by
    where l.code = join_site.code and l.used_at is null and l.expires_at > now() and m.active
    for update of l;
  if inviter is null and not public.registration_allowed(null) then
    raise exception 'This invite link does not work';
  end if;

  -- An earlier signup could have supplied someone else's password.
  update auth.users set encrypted_password = null where id = auth.uid();
  insert into public.members (id, name, invited_by) values (auth.uid(), trim(join_site.name), inviter);
  if inviter is not null then
    update public.invite_links set used_by = auth.uid(), used_at = now() where invite_links.code = join_site.code;
  end if;
end $$;

-- Trust only passwords set after joining. Legacy passwords have no provenance.
create table private.member_passwords (
  member_id uuid primary key references public.members on delete cascade,
  set_at timestamptz not null
);
revoke all on private.member_passwords from public, anon, authenticated;
-- Changing a password through Auth alone cannot upgrade an untrusted password session.
create function private.forget_member_password() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.member_passwords where member_id = new.id;
  return new;
end $$;
revoke all on function private.forget_member_password() from public, anon, authenticated;
create trigger forget_member_password after update of encrypted_password on auth.users
  for each row when (new.encrypted_password is distinct from old.encrypted_password)
  execute function private.forget_member_password();

create function public.confirm_member_password() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member() or coalesce(auth.jwt() -> 'amr' @> '[{"method":"password"}]', false) then
    raise exception 'Verify your email before setting a password';
  end if;
  insert into private.member_passwords (member_id, set_at) values (auth.uid(), now())
    on conflict (member_id) do update set set_at = excluded.set_at;
end $$;
revoke all on function public.confirm_member_password() from public, anon;
grant execute on function public.confirm_member_password() to authenticated;

create or replace function private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.members m where m.id = auth.uid() and m.active)
    and (not coalesce(auth.jwt() -> 'amr' @> '[{"method":"password"}]', false)
      or exists (
        select from private.member_passwords p join auth.sessions s on s.user_id = p.member_id
        where p.member_id = auth.uid() and s.id = (auth.jwt() ->> 'session_id')::uuid
          and s.created_at >= p.set_at
      ))
$$;
notify pgrst, 'reload schema';
