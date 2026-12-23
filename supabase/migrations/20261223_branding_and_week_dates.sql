-- Program branding, movable week dates (first day of the week, breaks), interviewee role.

-- Breaks: {"5": "2027-02-25"} means week 5 starts that day and later weeks follow from it.
alter table public.cohorts
  add column if not exists week_starts jsonb not null default '{}' check (jsonb_typeof(week_starts) = 'object');
alter table public.interviews add column if not exists interviewee_role text not null default '';

-- Branding is its own table because the sign-in page reads it before anyone has signed in.
create table if not exists public.branding (
  cohort_id uuid primary key references public.cohorts(id) on delete cascade,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and length(data::text) < 1500000),
  updated_at timestamptz not null default now()
);
alter table public.branding enable row level security;
create policy branding_read on public.branding for select to anon, authenticated using (true);
create policy branding_insert on public.branding for insert to authenticated
  with check (cohort_id = (select private.my_cohort()) and (select private.is_instructor()));
create policy branding_update on public.branding for update to authenticated
  using (cohort_id = (select private.my_cohort()) and (select private.is_instructor()))
  with check (cohort_id = (select private.my_cohort()) and (select private.is_instructor()));
revoke all on public.branding from anon, authenticated;
grant select on public.branding to anon, authenticated;
grant insert, update on public.branding to authenticated;
create trigger touch before update on public.branding for each row execute function private.touch();

revoke all on public.team_people from anon;

-- First day of a program week, allowing for moved weeks.
create or replace function private.week_date(c public.cohorts, w int) returns date
language sql stable set search_path = '' as $f$
  select coalesce(
    (select e.value::date + (w - e.key::int) * 7 from jsonb_each_text(c.week_starts) e
      where e.key::int between 2 and w order by e.key::int desc limit 1),
    c.start_date + (w - 1) * 7)
$f$;

create or replace function private.week_start(t uuid, w integer) returns timestamptz
language sql stable security definer set search_path = '' as $f$
  select private.week_date(c, w)::timestamp at time zone 'America/New_York'
  from public.teams tm join public.cohorts c on c.id = tm.cohort_id where tm.id = t
$f$;

-- A week locks at the end of the first day of the next one. Week 0, the starting
-- hypothesis, stays open until the end of the first tracked week's first day.
create or replace function private.lock_at(t uuid, w integer) returns timestamptz
language sql stable security definer set search_path = '' as $f$
  select (private.week_date(c, case when w = 0 then c.tracker_start_week else w + 1 end)::timestamp
          + interval '23 hours 59 minutes') at time zone 'America/New_York'
  from public.teams tm join public.cohorts c on c.id = tm.cohort_id where tm.id = t
$f$;

-- Same rules as before; messages no longer name a weekday.
create or replace function private.guard_week() returns trigger
language plpgsql security definer set search_path = '' as $f$
begin
  if not private.is_end_user() then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and (new.team_id <> old.team_id or (tg_table_name <> 'interviews' and new.week <> old.week)) then
    raise exception 'Team and week can''t be changed';
  end if;
  if private.is_instructor() then return coalesce(new, old); end if;
  if now() > private.lock_at(coalesce(new.team_id, old.team_id), coalesce(new.week, old.week))
     or (tg_op = 'UPDATE' and now() > private.lock_at(old.team_id, old.week)) then
    raise exception 'This week is locked';
  end if;
  return coalesce(new, old);
end $f$;

create or replace function private.guard_test() returns trigger language plpgsql security definer set search_path = '' as $f$
declare setup_open boolean;
begin
  if not private.is_end_user() then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and (new.team_id <> old.team_id or new.week <> old.week) then
    raise exception 'Team and week can''t be changed';
  end if;
  if private.is_instructor() then return coalesce(new, old); end if;
  setup_open := now() < private.week_start(coalesce(new.team_id, old.team_id), coalesce(new.week, old.week)) + interval '17 hours';
  if tg_op = 'DELETE' then
    if not setup_open then raise exception 'A test can''t be deleted after 5pm on the day it launches'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    new.closed_at := null; new.surprise := ''; new.meaning := ''; new.evidence := ''; new.closed_by := '{}';
    new.reached := null; new.got := null;
    return new;
  end if;
  if old.closed_at is not null then raise exception 'This test is closed out and locked'; end if;
  if (new.method, new.kind, new.name, new.element, new.design, new.prediction, new.action, new.n, new.pass, new.measures, new.set_up_by)
     is distinct from
     (old.method, old.kind, old.name, old.element, old.design, old.prediction, old.action, old.n, old.pass, old.measures, old.set_up_by)
     and not setup_open then
    raise exception 'Test setup locks at 5pm on the day it launches';
  end if;
  if new.method = 'iv' then new.reached := null; new.got := null; end if;
  if new.closed_at is not null then
    if new.method = 'prac' and (new.reached is null or new.got is null) then
      raise exception 'Enter people reached and met the criterion before submitting';
    end if;
    new.closed_at := now();
  end if;
  return new;
end $f$;
