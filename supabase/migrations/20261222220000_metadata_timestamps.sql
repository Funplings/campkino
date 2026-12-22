-- A preference or role assigned before this migration has an unknown creation time.
alter table private.member_preferences add column created_at timestamptz;
alter table private.member_roles add column created_at timestamptz;
alter table private.member_preferences alter column created_at set default now();
alter table private.member_roles alter column created_at set default now();
