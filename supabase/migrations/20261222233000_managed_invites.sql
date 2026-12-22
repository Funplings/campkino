-- Pause self-service invitations without changing quotas or invalidating links.
revoke execute on function public.make_invite_links(integer) from public, anon, authenticated;

-- Called by a database administrator. Attribute the invitation to the member
-- sharing the link, even when someone else runs the command for them.
create function private.issue_invites(inviter uuid, how_many integer default 1)
returns table(code text, expires_at timestamptz)
language plpgsql security invoker set search_path = '' as $$
begin
  if how_many is null or how_many not between 1 and 20 then
    raise exception 'Issue 1 to 20 links at a time';
  end if;
  if not exists (select from public.members where id = inviter and active) then
    raise exception 'Choose an active inviter';
  end if;
  return query
    insert into public.invite_links as link (made_by)
    select inviter from generate_series(1, how_many)
    returning link.code, link.expires_at;
end $$;
revoke all on function private.issue_invites(uuid, integer) from public, anon, authenticated;
notify pgrst, 'reload schema';
