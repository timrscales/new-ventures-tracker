// Instructor-only actions that need the service-role key: creating student
// logins, resetting passwords, moving and removing students.
// The caller must be signed in and have role = 'instructor' in public.members.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Readable temporary passwords: no 0/O, 1/l/I.
const ALPHA = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function tempPassword(len = 12) {
  const b = crypto.getRandomValues(new Uint8Array(len));
  let s = '';
  for (const x of b) s += ALPHA[x % ALPHA.length];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: { user }, error: uerr } = await admin.auth.getUser(token);
  if (uerr || !user) return json({ error: 'Not signed in' }, 401);
  const { data: me } = await admin.from('members').select('role, cohort_id').eq('user_id', user.id).maybeSingle();
  if (!me || me.role !== 'instructor') return json({ error: 'Instructors only' }, 403);
  const cohort = me.cohort_id;

  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }

  // A target student must be in the instructor's cohort, and must not be an instructor.
  async function student(user_id: string) {
    const { data } = await admin.from('members').select('user_id, role, cohort_id, email').eq('user_id', user_id).maybeSingle();
    return data && data.cohort_id === cohort && data.role === 'student' ? data : null;
  }

  switch (body.action) {
    case 'add': {
      const rows: { email: string; name: string; team: string }[] = Array.isArray(body.rows) ? body.rows.slice(0, 200) : [];
      const results = [];
      const teamIds = new Map<string, string>();
      for (const r of rows) {
        const email = String(r.email || '').trim().toLowerCase();
        const name = String(r.name || '').trim();
        const teamName = String(r.team || '').trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !teamName) { results.push({ email, team: teamName, error: 'Needs an email and a team' }); continue; }
        let teamId = teamIds.get(teamName.toLowerCase());
        if (!teamId) {
          const { data: t } = await admin.from('teams').select('id').eq('cohort_id', cohort).ilike('name', teamName).maybeSingle();
          if (t) teamId = t.id;
          else {
            const { data: nt, error } = await admin.from('teams').insert({ cohort_id: cohort, name: teamName }).select('id').single();
            if (error) { results.push({ email, team: teamName, error: 'Could not create team' }); continue; }
            teamId = nt.id;
          }
          teamIds.set(teamName.toLowerCase(), teamId!);
        }
        const password = tempPassword();
        const { data: cu, error: cerr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
        if (cerr || !cu.user) { results.push({ email, team: teamName, error: /already/i.test(cerr?.message || '') ? 'Already has a login' : 'Could not create login' }); continue; }
        const { error: merr } = await admin.from('members').insert({ user_id: cu.user.id, cohort_id: cohort, team_id: teamId, role: 'student', email, name, must_change_password: true });
        if (merr) { await admin.auth.admin.deleteUser(cu.user.id); results.push({ email, team: teamName, error: 'Could not add to roster' }); continue; }
        results.push({ email, team: teamName, password });
      }
      return json({ results });
    }
    case 'reset': {
      const s = await student(body.user_id);
      if (!s) return json({ error: 'Student not found' }, 404);
      const password = tempPassword();
      const { error } = await admin.auth.admin.updateUserById(s.user_id, { password });
      if (error) return json({ error: 'Could not reset password' }, 500);
      await admin.from('members').update({ must_change_password: true }).eq('user_id', s.user_id);
      return json({ password });
    }
    case 'move': {
      const s = await student(body.user_id);
      const { data: t } = await admin.from('teams').select('id, cohort_id').eq('id', body.team_id).maybeSingle();
      if (!s || !t || t.cohort_id !== cohort) return json({ error: 'Student or team not found' }, 404);
      const { error } = await admin.from('members').update({ team_id: t.id }).eq('user_id', s.user_id);
      return error ? json({ error: 'Could not move student' }, 500) : json({ ok: true });
    }
    case 'remove': {
      const s = await student(body.user_id);
      if (!s) return json({ error: 'Student not found' }, 404);
      const { error } = await admin.auth.admin.deleteUser(s.user_id); // members row cascades
      return error ? json({ error: 'Could not remove student' }, 500) : json({ ok: true });
    }
    case 'remove_team': {
      const { data: t } = await admin.from('teams').select('id, cohort_id').eq('id', body.team_id).maybeSingle();
      if (!t || t.cohort_id !== cohort) return json({ error: 'Team not found' }, 404);
      const { count } = await admin.from('members').select('user_id', { count: 'exact', head: true }).eq('team_id', t.id);
      if (count) return json({ error: 'Move or remove its students first' }, 400);
      const { error } = await admin.from('teams').delete().eq('id', t.id);
      return error ? json({ error: 'Could not delete team' }, 500) : json({ ok: true });
    }
    default:
      return json({ error: 'Unknown action' }, 400);
  }
});
