-- Add defaults separately so existing rows keep their unknown dates.
alter table public.films add column created_at timestamptz;
alter table public.thread_follows add column created_at timestamptz;
alter table public.reply_reads add column created_at timestamptz;
alter table public.legacy_film_ratings add column created_at timestamptz;
alter table public.private_notes add column created_at timestamptz, add column updated_at timestamptz;
alter table public.viewings add column updated_at timestamptz;
alter table public.members add column updated_at timestamptz;
alter table private.registration add column created_at timestamptz;
alter table private.member_passwords add column created_at timestamptz;

alter table public.films alter column created_at set default now();
alter table public.thread_follows alter column created_at set default now();
alter table public.reply_reads alter column created_at set default now();
alter table public.legacy_film_ratings alter column created_at set default now();
alter table public.private_notes alter column created_at set default now(), alter column updated_at set default now();
alter table public.viewings alter column updated_at set default now();
alter table public.members alter column updated_at set default now();
alter table private.registration alter column created_at set default now();
alter table private.member_passwords alter column created_at set default now();

-- save_viewing upserts both rows even when only the private note changed.
-- A private edit must not change the public viewing timestamp.
create function private.stamp_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.stamp_edit() from public, anon, authenticated;

create trigger stamp_viewing before update on public.viewings
  for each row when ((old.film_id, old.seen_on, old.score) is distinct from
                     (new.film_id, new.seen_on, new.score))
  execute function private.stamp_edit();
create trigger stamp_note before update on public.private_notes
  for each row when ((old.body, old.tags) is distinct from (new.body, new.tags))
  execute function private.stamp_edit();
create trigger stamp_profile before update on public.members
  for each row when ((old.bio, old.favorite_1, old.favorite_2, old.favorite_3, old.favorite_4) is distinct from
                     (new.bio, new.favorite_1, new.favorite_2, new.favorite_3, new.favorite_4))
  execute function private.stamp_edit();

-- Unknown past deactivations must stay in effect until explicitly reversed.
alter table public.members
  add column deactivated_at timestamptz,
  add column deactivated_by uuid references public.members(id) on delete set null,
  add column deactivated_before_tracking boolean not null default false;
update public.members set deactivated_before_tracking = true where not active;
alter table public.members drop column active;
alter table public.members
  add column active boolean generated always as
    (deactivated_at is null and not deactivated_before_tracking) stored,
  add constraint deactivation_has_date check (deactivated_by is null or deactivated_at is not null);

-- Only an owner can change access. Repeating a request preserves the original actor and time.
create function public.set_member_active(target uuid, enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'Only owners can change member access'; end if;
  if target = auth.uid() then raise exception 'You cannot change your own access'; end if;
  if enabled is null or target is null then raise exception 'Specify the member and access state'; end if;
  update public.members
    set deactivated_at = case when not enabled then now() end,
        deactivated_by = case when not enabled then auth.uid() end,
        deactivated_before_tracking = false
    where id = target and active <> enabled;
end $$;
revoke all on function public.set_member_active(uuid, boolean) from public, anon;
grant execute on function public.set_member_active(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
