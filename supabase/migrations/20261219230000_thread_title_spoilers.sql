alter table public.threads add column title_spoiler boolean not null default false;
grant insert (title_spoiler) on public.threads to authenticated;

-- Replace the old signature so clients omitting the flag still resolve a single function.
drop function public.start_thread(uuid, text, uuid[], text);
create function public.start_thread(
  thread_id uuid, title text, film_ids uuid[], body text, title_spoiler boolean default false
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(cardinality(film_ids), 0) <> 1 then
    raise exception 'A discussion needs exactly one film';
  end if;
  insert into public.threads (id, title, title_spoiler)
    values (start_thread.thread_id, trim(start_thread.title), start_thread.title_spoiler);
  insert into public.thread_films (thread_id, film_id, position) values (start_thread.thread_id, film_ids[1], 1);
  insert into public.posts (thread_id, body) values (start_thread.thread_id, trim(start_thread.body));
end $$;

revoke execute on function public.start_thread(uuid, text, uuid[], text, boolean) from public, anon;
grant execute on function public.start_thread(uuid, text, uuid[], text, boolean) to authenticated;
