-- Numbers about the site, for owners only. They come from the tables, so no other service is needed.
create function public.site_stats(weeks int default 12) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  first_week timestamptz;
begin
  if not private.is_owner() then raise exception 'Only owners can see the numbers'; end if;
  weeks := least(greatest(coalesce(weeks, 12), 1), 52);
  first_week := date_trunc('week', now()) - (weeks - 1) * interval '1 week';
  return jsonb_build_object(
    'totals', jsonb_build_object(
      'members',     (select count(*) from public.members m where m.active),
      'waiting',     (select count(*) from auth.users u where not exists (select 1 from public.members m where m.id = u.id)),
      'discussions', (select count(*) from public.threads),
      'posts',       (select count(*) from public.posts),
      'viewings',    (select count(*) from public.viewings),
      'links_made',  (select count(*) from public.invite_links),
      'links_used',  (select count(*) from public.invite_links l where l.used_at is not null),
      'links_open',  (select count(*) from public.invite_links l where l.used_at is null and l.expires_at > now())
    ),
    'weeks', (
      select jsonb_agg(jsonb_build_object(
        'week',        w.week::date,
        'joined',      (select count(*) from public.members m where m.joined_at >= w.week and m.joined_at < w.week + interval '1 week'),
        'posters',     (select count(distinct p.author_id) from public.posts p where p.created_at >= w.week and p.created_at < w.week + interval '1 week'),
        'posts',       (select count(*) from public.posts p where p.created_at >= w.week and p.created_at < w.week + interval '1 week'),
        'discussions', (select count(*) from public.threads t where t.created_at >= w.week and t.created_at < w.week + interval '1 week'),
        'viewings',    (select count(*) from public.viewings v where v.created_at >= w.week and v.created_at < w.week + interval '1 week'),
        'links_made',  (select count(*) from public.invite_links l where l.created_at >= w.week and l.created_at < w.week + interval '1 week'),
        'links_used',  (select count(*) from public.invite_links l where l.used_at >= w.week and l.used_at < w.week + interval '1 week')
      ) order by w.week desc)
      from generate_series(first_week, date_trunc('week', now()), interval '1 week') as w (week)
    )
  );
end $$;

revoke all on function public.site_stats(int) from public, anon, authenticated;
grant execute on function public.site_stats(int) to authenticated;
