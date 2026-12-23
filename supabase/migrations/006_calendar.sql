create table public.staffline_calendar (
 center_id integer primary key references public.staffline_workspace(id) on delete cascade,
 token_hash text not null unique,
 events jsonb not null default '[]'::jsonb,
 assigned jsonb not null default '{}'::jsonb,
 version uuid not null default gen_random_uuid(),
 skipped integer not null default 0,
 start_date date,
 synced_at timestamptz,
 ratio integer check (ratio between 1 and 20)
);
alter table public.staffline_calendar enable row level security;
revoke all on public.staffline_calendar from public, anon, authenticated;
grant select,insert,update,delete on public.staffline_calendar to service_role;
