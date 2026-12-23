-- Team passwords that instructors can look up. Sign-in still checks the hashed copy in auth.users.
-- Only the admin function writes here, and only for team logins, never the instructor login.
create table public.team_passwords (
  user_id uuid primary key references public.members(user_id) on delete cascade,
  password text not null,
  updated_at timestamptz not null default now()
);
alter table public.team_passwords enable row level security;
create policy team_passwords_read on public.team_passwords for select to authenticated using (
  (select private.is_instructor()) and exists (
    select 1 from public.members m
    where m.user_id = team_passwords.user_id and m.role = 'student' and m.cohort_id = (select private.my_cohort())));
revoke all on public.team_passwords from anon, authenticated;
grant select on public.team_passwords to authenticated;
grant select, insert, update, delete on public.team_passwords to service_role;

-- Signs a login out on every device. Called by the admin function after a password change.
create function public.end_sessions(uid uuid) returns void
language sql security definer set search_path = '' as $f$
  delete from auth.sessions where user_id = uid
$f$;
revoke all on function public.end_sessions(uuid) from public, anon, authenticated;
grant execute on function public.end_sessions(uuid) to service_role;

-- A team's access ends as soon as its session does, rather than when its token expires.
create or replace function private.my_team() returns uuid
language sql stable security definer set search_path = '' as $f$
  select team_id from public.members
  where user_id = auth.uid()
    and exists (select 1 from auth.sessions s where s.user_id = auth.uid() and s.id::text = auth.jwt() ->> 'session_id')
$f$;
