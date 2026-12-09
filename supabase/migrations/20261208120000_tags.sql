-- Tags on diary entries. They are with the notes, so only the author can read them.

alter table public.private_notes
  add column tags text[] not null default '{}'
    check (cardinality(tags) <= 30 and length(tags::text) <= 2000 and array_position(tags, null) is null),
  drop constraint private_notes_body_check,
  -- Tags without a note are fine.
  add constraint private_notes_body_check
    check (length(body) <= 20000 and (length(trim(body)) > 0 or cardinality(tags) > 0));
grant insert (tags), update (tags) on public.private_notes to authenticated;

drop function public.save_viewing(uuid, uuid, date, text, boolean);
create function public.save_viewing(viewing_id uuid, film_id uuid, seen_on date, note text, talk boolean, tags text[] default '{}') returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.viewings (id, film_id, seen_on)
    values (save_viewing.viewing_id, save_viewing.film_id, save_viewing.seen_on)
    on conflict (id) do update set film_id = excluded.film_id, seen_on = excluded.seen_on;

  if trim(coalesce(note, '')) = '' and coalesce(cardinality(save_viewing.tags), 0) = 0 then
    delete from public.private_notes n where n.viewing_id = save_viewing.viewing_id;
  else
    insert into public.private_notes (viewing_id, body, tags)
      values (save_viewing.viewing_id, trim(coalesce(note, '')), coalesce(save_viewing.tags, '{}'))
      on conflict on constraint private_notes_pkey do update set body = excluded.body, tags = excluded.tags;
  end if;

  delete from public.talk_flags t where t.member_id = auth.uid() and t.film_id = save_viewing.film_id;
  if talk then
    insert into public.talk_flags (film_id) values (save_viewing.film_id);
  end if;
end $$;
revoke all on function public.save_viewing(uuid, uuid, date, text, boolean, text[]) from public, anon, authenticated;
grant execute on function public.save_viewing(uuid, uuid, date, text, boolean, text[]) to authenticated;

/* Adds diary entries that are not there yet: [{title, year, date, note, tags}]. Returns how many were new. */
create or replace function public.import_viewings(entries jsonb) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  e record;
  film uuid;
  viewing uuid;
  added int := 0;
begin
  if jsonb_array_length(entries) > 500 then
    raise exception 'Send 500 entries or fewer';
  end if;
  for e in select * from jsonb_to_recordset(entries) as x (title text, year int, date date, note text, tags text[]) loop
    film := public.add_film(e.title, e.year);
    continue when exists (
      select 1 from public.viewings v where v.member_id = auth.uid() and v.film_id = film and v.seen_on = e.date);
    insert into public.viewings (film_id, seen_on) values (film, e.date) returning id into viewing;
    if trim(coalesce(e.note, '')) <> '' or cardinality(e.tags) > 0 then
      insert into public.private_notes (viewing_id, body, tags) values (viewing, trim(coalesce(e.note, '')), coalesce(e.tags, '{}'));
    end if;
    added := added + 1;
  end loop;
  return added;
end $$;
