create table public.thread_follows (
  member_id uuid not null default auth.uid() references public.members(id) on delete cascade,
  thread_id uuid not null references public.threads(id) on delete cascade,
  primary key (member_id, thread_id)
);
create index thread_follows_thread on public.thread_follows(thread_id);
alter table public.thread_follows enable row level security;
revoke all on public.thread_follows from public, anon, authenticated;
grant select, insert (thread_id), delete on public.thread_follows to authenticated;
create policy "Members manage their own followed threads" on public.thread_follows
  for all to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()))
  with check (member_id = (select auth.uid()) and (select private.is_member()));

create table public.reply_reads (
  member_id uuid not null default auth.uid() references public.members(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  primary key (member_id, post_id)
);
create index reply_reads_post on public.reply_reads(post_id);
alter table public.reply_reads enable row level security;
revoke all on public.reply_reads from public, anon, authenticated;
grant select, insert (post_id) on public.reply_reads to authenticated;
create policy "Members see their own read receipts" on public.reply_reads
  for select to authenticated
  using (member_id = (select auth.uid()) and (select private.is_member()));
create policy "Members record only their own reads" on public.reply_reads
  for insert to authenticated
  with check (member_id = (select auth.uid()) and (select private.is_member()));

-- Existing conversations are history, not new notifications.
insert into public.reply_reads (member_id, post_id)
select case when p.reply_to is null then t.author_id else parent.author_id end, p.id
from public.posts p
join public.threads t on t.id = p.thread_id
left join public.posts parent on parent.id = p.reply_to
where (case when p.reply_to is null then t.author_id else parent.author_id end)
  is distinct from p.author_id
and (case when p.reply_to is null then t.author_id else parent.author_id end) is not null;

notify pgrst, 'reload schema';
