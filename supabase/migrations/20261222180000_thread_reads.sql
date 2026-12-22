create table public.thread_reads (
  member_id uuid not null references public.members on delete cascade,
  thread_id uuid not null references public.threads on delete cascade,
  read_until timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (member_id, thread_id)
);
create index thread_reads_thread on public.thread_reads(thread_id);
alter table public.thread_reads enable row level security;
revoke all on public.thread_reads from public, anon, authenticated;
grant select on public.thread_reads to authenticated;
create policy "Your own reading progress" on public.thread_reads for select to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()));

-- Per-reply receipts can have gaps. Never mark an earlier unread notification
-- as read just because a later one was seen.
with notifications as (
  select p.id,p.thread_id,p.created_at,
    case when p.reply_to is null then opener.author_id else parent.author_id end as recipient,
    p.author_id
  from public.posts p join public.threads t on t.id=p.thread_id
  join public.posts opener on opener.id=t.opening_post_id
  left join public.posts parent on parent.id=p.reply_to
  where p.id<>t.opening_post_id
)
insert into public.thread_reads(member_id,thread_id,read_until)
select n.recipient,n.thread_id,
  least(max(n.created_at) filter (where r.post_id is not null),
        min(n.created_at) filter (where r.post_id is null) - interval '1 microsecond')
from notifications n left join public.reply_reads r on r.member_id=n.recipient and r.post_id=n.id
where n.recipient is not null and n.recipient is distinct from n.author_id
group by n.recipient,n.thread_id having count(r.post_id)>0;
drop table public.reply_reads;

-- Derive timestamps and thread IDs from actual posts, never from a device clock.
create function public.mark_thread_reads(post_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member() then raise exception 'Only members can mark discussions read'; end if;
  insert into public.thread_reads(member_id,thread_id,read_until)
    select auth.uid(),thread_id,max(created_at) from public.posts
    where id=any(post_ids) group by thread_id order by thread_id
  on conflict (member_id,thread_id) do update set read_until=excluded.read_until
    where thread_reads.read_until < excluded.read_until;
end $$;
revoke all on function public.mark_thread_reads(uuid[]) from public, anon;
grant execute on function public.mark_thread_reads(uuid[]) to authenticated;
notify pgrst, 'reload schema';
