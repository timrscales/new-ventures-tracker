-- Interview tests now ask who you'll interview (design) and what you'll ask (questions) separately.
-- The form no longer asks which part of the hypothesis a test covers, so element gets a default.
alter table public.tests add column questions text not null default '';
alter table public.tests alter column element set default '';

-- Same as before, with questions included in the setup lock.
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
  if (new.method, new.kind, new.name, new.element, new.design, new.questions, new.prediction, new.action, new.n, new.pass, new.measures, new.set_up_by)
     is distinct from
     (old.method, old.kind, old.name, old.element, old.design, old.questions, old.prediction, old.action, old.n, old.pass, old.measures, old.set_up_by)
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
