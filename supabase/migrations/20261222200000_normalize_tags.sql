-- Preserve the first occurrence and its position. Keep null elements so the
-- existing constraint still rejects malformed input.
create function private.normalize_tags(input text[]) returns text[]
language sql immutable strict set search_path = '' as $$
  select array(
    select tag from (
      select lower(trim(regexp_replace(value, '[[:space:]]+', ' ', 'g'))) as tag, pos
      from unnest(input) with ordinality as t(value, pos)
    ) cleaned
    where tag is distinct from ''
    group by tag order by min(pos)
  )
$$;
revoke all on function private.normalize_tags(text[]) from public, anon, authenticated;

-- Preserve the time of the member's last edit during this one-time cleanup.
alter table public.private_notes disable trigger stamp_note;
delete from public.private_notes
  where trim(body) = '' and private.normalize_tags(tags) = '{}';
update public.private_notes set tags = private.normalize_tags(tags)
  where tags is distinct from private.normalize_tags(tags);
alter table public.private_notes enable trigger stamp_note;

create function private.clean_note_tags() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.tags := private.normalize_tags(new.tags);
  return new;
end $$;
revoke all on function private.clean_note_tags() from public, anon, authenticated;
-- PostgreSQL fires this before stamp_note, so case-only edits are no-ops.
create trigger normalize_note_tags before insert or update of tags on public.private_notes
  for each row execute function private.clean_note_tags();
