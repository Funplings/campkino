/* Each discussion belongs to exactly one film. The table can still hold more, so this is easy to undo. */
create unique index thread_films_one_film on public.thread_films (thread_id);

create or replace function public.start_thread(thread_id uuid, title text, film_ids uuid[], body text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(cardinality(film_ids), 0) <> 1 then
    raise exception 'A discussion needs exactly one film';
  end if;
  insert into public.threads (id, title) values (start_thread.thread_id, trim(start_thread.title));
  insert into public.thread_films (thread_id, film_id, position) values (start_thread.thread_id, film_ids[1], 1);
  insert into public.posts (thread_id, body) values (start_thread.thread_id, trim(start_thread.body));
end $$;
