alter table public.staffline_profiles
  add column preferred_name text not null default '' check(length(preferred_name)<=50),
  add column calendar_view text not null default 'Auto' check(calendar_view in ('Auto','Day','Week','Month','Roster'));
