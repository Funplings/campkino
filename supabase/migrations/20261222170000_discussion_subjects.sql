alter table public.threads
  add column film_id uuid references public.films on delete restrict,
  add column person_id uuid references public.people on delete restrict,
  add column category text not null default 'casual' check (category in ('casual','serious')),
  add column opening_post_id uuid;
update public.threads t set film_id=f.film_id from public.thread_films f where f.thread_id=t.id;
update public.threads t set opening_post_id=(
  select p.id from public.posts p where p.thread_id=t.id order by p.created_at,p.id limit 1
);
-- Stop rather than delete or guess a subject for any incomplete historical rows.
do $$ begin
  if exists(select from public.threads where film_id is null or opening_post_id is null) then
    raise exception 'Repair discussions without a film or post before migrating';
  end if;
end $$;
alter table public.threads
  add constraint one_subject check (num_nonnulls(film_id,person_id)=1),
  alter column opening_post_id set not null,
  add constraint opening_post_in_thread foreign key (opening_post_id,id)
    references public.posts(id,thread_id) deferrable initially deferred;
create index threads_film on public.threads(film_id,category);
create index threads_person on public.threads(person_id,category);
drop function public.start_thread(uuid,text,uuid[],text,boolean);
drop table public.thread_films;

create function public.start_thread(thread_id uuid, title text, body text, category text,
    film_id uuid default null, person_id uuid default null, title_spoiler boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare opener uuid := gen_random_uuid();
begin
  if not private.is_member() then raise exception 'Only members can start a discussion'; end if;
  insert into public.threads(id,title,title_spoiler,film_id,person_id,category,opening_post_id)
    values(thread_id,trim(title),coalesce(title_spoiler,false),film_id,person_id,category,opener);
  insert into public.posts(id,thread_id,body) values(opener,thread_id,trim(body));
end $$;

create function public.move_thread(target uuid, destination text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'Only owners can move discussions'; end if;
  update public.threads set category=destination where id=target;
  if not found then raise exception 'Discussion not found'; end if;
end $$;
revoke all on function public.start_thread(uuid,text,text,text,uuid,uuid,boolean), public.move_thread(uuid,text) from public, anon;
grant execute on function public.start_thread(uuid,text,text,text,uuid,uuid,boolean), public.move_thread(uuid,text) to authenticated;
notify pgrst, 'reload schema';
