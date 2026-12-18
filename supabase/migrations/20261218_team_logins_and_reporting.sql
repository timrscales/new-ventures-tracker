-- Shared team logins, tracker week window, signing names, hypothesis snapshots, editable test setup.
alter table public.cohorts
  add column if not exists tracker_start_week int not null default 3 check (tracker_start_week between 1 and 20),
  add column if not exists tracker_end_week int not null default 7 check (tracker_end_week between 1 and 20);

create table if not exists public.team_people (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  email text not null default '',
  phone text not null default '',
  created_at timestamptz not null default now()
);
alter table public.team_people enable row level security;
create policy team_people_read on public.team_people for select using ((select private.can_see_team(team_id)));
create policy team_people_insert on public.team_people for insert with check (team_id = (select private.my_team()));
create policy team_people_update on public.team_people for update using (team_id = (select private.my_team())) with check (team_id = (select private.my_team()));
create policy team_people_delete on public.team_people for delete using (team_id = (select private.my_team()));
revoke truncate, trigger, references on public.team_people from anon, authenticated;

alter table public.pull_entries add column if not exists signed_by text[] not null default '{}';
alter table public.interviews add column if not exists hyp jsonb;
alter table public.tests
  add column if not exists set_up_by text[] not null default '{}',
  add column if not exists closed_by text[] not null default '{}';

-- Test setup stays editable until 5pm on the Thursday the test launches.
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
    if not setup_open then raise exception 'A test can''t be deleted after Thursday 5pm'; end if;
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
    raise exception 'Test setup locked at Thursday 5pm';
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
