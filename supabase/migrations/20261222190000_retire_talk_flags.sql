create function public.save_viewing(viewing_id uuid, film_id uuid, seen_on date, note text, tags text[] default '{}') returns void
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
end $$;
revoke all on function public.save_viewing(uuid,uuid,date,text,text[]) from public, anon;
grant execute on function public.save_viewing(uuid,uuid,date,text,text[]) to authenticated;
create or replace function public.save_rated_viewing(
  viewing_id uuid, film_id uuid, seen_on date, note text, tags text[], rating integer
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform public.save_viewing(viewing_id, film_id, seen_on, note, tags);
  update public.viewings v set score = rating where v.id = viewing_id;
  if rating is not null then
    delete from public.legacy_film_ratings r
      where r.member_id = auth.uid() and r.film_id = save_rated_viewing.film_id;
  end if;
end $$;
drop function public.save_viewing(uuid,uuid,date,text,boolean,text[]);
drop table public.talk_flags;
notify pgrst, 'reload schema';
