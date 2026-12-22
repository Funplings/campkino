-- A discussion is made whole, or not at all: its row, its film and its opening post together.
-- Before, a member could insert a thread row directly, with no film and no post.
-- Now start_thread is the only way in. It runs as the database owner, so it checks membership itself.
revoke insert on public.threads, public.thread_films from authenticated;
drop policy "You start threads as yourself" on public.threads;
drop policy "You choose the films for your own thread" on public.thread_films;

create or replace function public.start_thread(
  thread_id uuid, title text, film_ids uuid[], body text, title_spoiler boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member() then
    raise exception 'Only members can start a discussion';
  end if;
  if coalesce(cardinality(film_ids), 0) <> 1 then
    raise exception 'A discussion needs exactly one film';
  end if;
  -- The author of both rows is the member who asks: the column defaults read the token.
  insert into public.threads (id, title, title_spoiler)
    values (start_thread.thread_id, trim(start_thread.title), coalesce(start_thread.title_spoiler, false));
  insert into public.thread_films (thread_id, film_id, position) values (start_thread.thread_id, film_ids[1], 1);
  insert into public.posts (thread_id, body) values (start_thread.thread_id, trim(start_thread.body));
end $$;

notify pgrst, 'reload schema';
