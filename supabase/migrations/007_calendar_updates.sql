-- Only a wake-up signal is streamed. Calendar contents remain service-role only.
create table public.staffline_calendar_updates (
 center_id integer primary key references public.staffline_workspace(id) on delete cascade,
 changed_at timestamptz not null default clock_timestamp()
);
alter table public.staffline_calendar_updates enable row level security;
revoke all on public.staffline_calendar_updates from public, anon, authenticated;
grant select on public.staffline_calendar_updates to authenticated;

create schema if not exists staffline_internal;
revoke all on schema staffline_internal from public, anon;
grant usage on schema staffline_internal to authenticated;

create function staffline_internal.can_receive_updates(target integer) returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.staffline_workspace w join auth.users u on u.id=auth.uid()
  where w.id=target and u.email_confirmed_at is not null and u.email is not null
  and (w.data->'staff') @> jsonb_build_array(jsonb_build_object('active',true,'email',lower(u.email)))
 );
$$;
revoke all on function staffline_internal.can_receive_updates(integer) from public, anon;
grant execute on function staffline_internal.can_receive_updates(integer) to authenticated;
create policy active_center_only on public.staffline_calendar_updates for select to authenticated
using (staffline_internal.can_receive_updates(center_id));

create function staffline_internal.signal_calendar() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op = 'DELETE' then
   update public.staffline_calendar_updates set changed_at=clock_timestamp() where center_id=old.center_id;
 else
   insert into public.staffline_calendar_updates(center_id) values(new.center_id)
   on conflict(center_id) do update set changed_at=clock_timestamp();
 end if;
 return null;
end;
$$;
revoke all on function staffline_internal.signal_calendar() from public, anon, authenticated;
insert into public.staffline_calendar_updates(center_id) select center_id from public.staffline_calendar;
create trigger signal_calendar after insert or update or delete on public.staffline_calendar
for each row execute function staffline_internal.signal_calendar();
alter publication supabase_realtime add table public.staffline_calendar_updates;
