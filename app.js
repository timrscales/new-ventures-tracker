import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const R = document.getElementById('root');

// ---------- constants carried from the prototype ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const F = ['Target customer', 'Project', 'Unavoidable', 'Looking', 'Lacking'];
const K = ['who', 'project', 'unavoidable', 'looking', 'lacking'];
const L = ['We believe that…', 'need to…', 'because…', 'Their current options are…', 'but those options are lacking because…'];
const H = ['Who exactly? Narrow enough that you could name 20 real people. Describe their situation or trigger, not just demographics.', 'The project already on their to-do list, in their words, not your product. It should finish the phrase "need to…"', 'Why they can\'t skip it or put it off: a deadline, a requirement, or a real cost of doing nothing.', 'How they are already trying to solve it today: tools, people, workarounds, money or time spent.', 'Why those options fall short for them: too slow, too costly, too hard, or missing something they need.'];
const SCN = ['Project', 'Unavoidable', 'Looking', 'Lacking'];
const SCW = { c: 'confirmed', x: 'contradicted', n: "didn't come up", '': 'not scored yet' };
const UE = [['price', 'Price per sale', '$', 'What one customer pays you for one purchase. Use the price you are testing, not a hope.'],
  ['ctd', 'Cost to deliver one sale', '$', 'Everything it takes to deliver once: team hours at a real wage, software, fees, AI calls.'],
  ['freq', 'Purchases per customer per year', '#', 'How often the same customer buys again in a year.'],
  ['life', 'Years a customer stays', '#', 'Be conservative. Under a year is fine: write 0.5.'],
  ['reach', 'Cost to reach one prospect', '$', 'Ads, events, time spent on outreach, divided by people reached.'],
  ['conv', 'Share of prospects who buy', '%', 'From a test, ideally a pay test. Interviews saying yes don\'t count.']];
const KINDS = ['Landing page', 'Pre-sale', 'Pilot offer', 'Concierge run', 'Fake door', 'Other'];

// ---------- state ----------
const S = {
  user: null, me: null, cohort: null, teams: [], teamId: null,
  members: [], pull: [], ivs: [], tests: [], ue: [],
  all: null, dashWeek: null,
  ivSel: null, exSel: null, tab: 'journal', newEx: null, draft: null, ueDraft: null, added: null,
};
const isIns = () => S.me?.role === 'instructor';
const team = () => S.teams.find(t => t.id === S.teamId);
const N = () => S.cohort?.interviews_per_week ?? 5;

// ---------- dates (course runs Thursday to Wednesday, Eastern) ----------
const DAY = 864e5;
const startDate = () => { const [y, m, d] = S.cohort.start_date.split('-').map(Number); return new Date(y, m - 1, d); };
const weekOf = date => { const d = Math.floor((date - startDate()) / DAY); return d < 0 ? 0 : Math.min(S.cohort.weeks, Math.floor(d / 7) + 1); };
const curWeek = () => weekOf(new Date());
const fmtD = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const weekStart = w => new Date(startDate().getTime() + (w - 1) * 7 * DAY);
const weekRange = w => w < 1 ? 'Before Week 1' : `${fmtD(weekStart(w))} – ${fmtD(new Date(weekStart(w).getTime() + 6 * DAY))}`;
const lockAt = w => new Date(startDate().getTime() + w * 7 * DAY + (23 * 60 + 59) * 6e4);
const isLocked = w => new Date() > lockAt(w);
const ro = w => isIns() || (w != null && isLocked(w));
const wkName = w => w ? `Week ${w}` : 'Starting hypothesis';
const dueWed = w => fmtD(new Date(weekStart(w).getTime() + 6 * DAY));

// ---------- small helpers ----------
let toastT;
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', 4000); }
const fail = (error, what) => { if (error) { console.error(error); toast(`${what}: ${error.message || error}`); return true; } return false; };
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const usd = x => '$' + Math.round(x).toLocaleString('en-US');
const fmtU = (u, v) => v === '' || v == null ? '—' : u === '$' ? usd(v) : u === '%' ? v + '%' : String(v);
const lc = s => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
const pullSent = v => { const f = k => `<b>${esc(lc(String(v?.[k] || '…').trim().replace(/\.$/, '') || '…'))}</b>`; return `<p class="pullsent">We believe that ${f('who')} need to ${f('project')} because ${f('unavoidable')}. Their current options are ${f('looking')} but those options are lacking because ${f('lacking')}.</p>`; };
const pullDl = v => `<dl class="pull">${K.map((k, i) => `<dt>${F[i]}</dt><dd>${esc(v[k])}</dd>`).join('')}</dl>`;
const sameHyp = (a, b) => K.every(k => (a?.[k] || '').trim() === (b?.[k] || '').trim());
const complete = v => !!v.target_match && v.scores.every(x => x) && v.scores.every((x, j) => x === 'n' || String(v.quotes[j] || '').trim());
const counts = v => v.target_match === 'Yes' && complete(v);
const whyNot = v => !v.target_match ? 'Target match not answered' : v.target_match !== 'Yes' ? 'Not the target customer' : v.scores.some(x => !x) ? 'Scorecard not finished' : 'Quote missing';
const dots = sc => sc.map((x, j) => `<span class="dot ${x === 'c' ? '' : x === 'x' ? 'bad' : 'idle'}" title="${SCN[j]}: ${SCW[x]}" aria-label="${SCN[j]}: ${SCW[x]}" role="img"></span>`).join('');
const testOf = (w, tests = S.tests) => tests.find(e => e.week === w);
const tally = (e, ivs = S.ivs) => { if (e.method !== 'iv') return { reached: e.reached, got: e.got }; const r = ivs.filter(i => i.week === e.week && i.target_match === 'Yes'); return { reached: r.length, got: r.filter(i => i.criterion === 1).length }; };
const res = (e, ivs) => { if (!e) return '<span class="tag bad">Not set up</span>'; const t = tally(e, ivs); if (!e.closed_at) return new Date() < weekStart(e.week) ? '<span class="tag">Launches Thu</span>' : '<span class="tag warn">Running</span>'; return t.got >= e.pass ? `<span class="tag ok">Pass · ${t.got} of ${t.reached}</span>` : `<span class="tag bad">Fail · ${t.got} of ${t.reached}</span>`; };
const passed = (e, ivs) => { const t = tally(e, ivs); return t.got >= e.pass; };
const latestBefore = (w, list = S.pull) => [...list].filter(p => p.week < w).sort((a, b) => b.week - a.week)[0];
const blankUE = () => Object.fromEntries(UE.map(([k]) => [k, { v: '', m: false, src: '' }]));
const ueCalc = (v, gen) => {
  let [p, c, f, l, r, cv] = ['price', 'ctd', 'freq', 'life', 'reach', 'conv'].map(k => +v?.[k]?.v || 0);
  if (gen) { p *= 1.25; c *= .75; l *= 1.5; r *= .5; }
  const contrib = p - c, cac = cv > 0 ? r / (cv / 100) : 0, ltv = contrib * f * l, ratio = cac > 0 ? ltv / cac : 0, payback = contrib > 0 && f > 0 ? cac / (contrib * f / 12) : 0;
  return { contrib, cac, ltv, ratio, payback, margin: p ? contrib / p : 0 };
};
const measured = d => UE.filter(([k]) => d?.[k]?.m && String(d[k].src || '').trim()).length;
const ueStarted = d => d && UE.some(([k]) => d[k]?.v !== '' && d[k]?.v != null);

// ---------- data ----------
async function loadMe() {
  const { data: { user } } = await sb.auth.getUser();
  S.user = user;
  if (!user) return false;
  const { data: me, error } = await sb.from('members').select('*').eq('user_id', user.id).maybeSingle();
  if (fail(error, 'Could not load your account')) return false;
  S.me = me;
  if (!me) return true;
  const { data: c } = await sb.from('cohorts').select('*').eq('id', me.cohort_id).single();
  S.cohort = c;
  const { data: teams } = await sb.from('teams').select('*').order('name');
  S.teams = teams || [];
  S.teamId = isIns() ? (sessionStorage.getItem('nv-team') || null) : me.team_id;
  if (S.teamId && !S.teams.some(t => t.id === S.teamId)) S.teamId = null;
  return true;
}
async function loadTeam() {
  if (!S.teamId) return;
  const id = S.teamId;
  const [m, p, i, t, u] = await Promise.all([
    sb.from('members').select('*').eq('team_id', id).order('name'),
    sb.from('pull_entries').select('*').eq('team_id', id).order('week'),
    sb.from('interviews').select('*').eq('team_id', id).order('created_at', { ascending: false }),
    sb.from('tests').select('*').eq('team_id', id).order('week'),
    sb.from('unit_econ').select('*').eq('team_id', id).order('week'),
  ]);
  for (const r of [m, p, i, t, u]) if (fail(r.error, 'Could not load team data')) return;
  Object.assign(S, { members: m.data, pull: p.data, ivs: i.data, tests: t.data, ue: u.data, draft: null, ueDraft: null });
}
async function loadAll() {
  const [p, i, t, u, m] = await Promise.all([
    sb.from('pull_entries').select('team_id,week,who,project,unavoidable,looking,lacking,submitted_at,short_reason'),
    sb.from('interviews').select('team_id,week,target_match,scores,quotes,criterion'),
    sb.from('tests').select('*'),
    sb.from('unit_econ').select('*'),
    sb.from('members').select('*').order('name'),
  ]);
  for (const r of [p, i, t, u, m]) if (fail(r.error, 'Could not load class data')) return;
  S.all = { pull: p.data, ivs: i.data, tests: t.data, ue: u.data, members: m.data };
}

// ---------- shell ----------
const stuNav = [['home', 'Home'], ['team', 'Team'], ['pull', 'PULL journal'], ['interviews', 'Interviews'], ['experiments', 'Weekly tests'], ['math', 'Unit economics']];
const insNav = [['dashboard', 'All teams'], ['people', 'Students & settings']];
const pages = () => isIns() ? [...insNav.map(x => x[0]), ...(S.teamId ? stuNav.map(x => x[0]) : [])] : stuNav.map(x => x[0]);
const view = () => { const h = location.hash.slice(1), p = pages(); return p.includes(h) ? h : p[0]; };

function shell(inner) {
  const W = curWeek(), cur = view();
  const steps = Array.from({ length: S.cohort.weeks }, (_, i) => `<i class="${i + 1 < W ? 'done' : i + 1 === W ? 'now' : ''}"></i>`).join('');
  const link = ([h, t]) => `<a href="#${h}" class="${cur === h ? 'on' : ''}">${t}</a>`;
  const navHtml = isIns()
    ? insNav.map(link).join('') + `<div class="navsect">Team view</div><div style="padding:0 4px 6px"><select data-act="pickteam" aria-label="Team to view"><option value="">Choose a team…</option>${S.teams.map(t => `<option value="${t.id}" ${t.id === S.teamId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>` + (S.teamId ? stuNav.map(link).join('') : '')
    : stuNav.map(link).join('');
  return `<div class="app"><aside class="side">
  <div class="brand"><span class="mark" aria-hidden="true">NV</span><div><b>New Ventures</b><small>${esc(isIns() ? 'Instructor' : team()?.name || '')}</small></div></div>
  <div class="wk"><small><span>${W ? `Week ${W} of ${S.cohort.weeks}` : `Starts ${fmtD(startDate())}`}</span><span>${W ? weekRange(W) : ''}</span></small><div class="steps" aria-hidden="true">${steps}</div></div>
  <nav aria-label="Pages">${navHtml}</nav>
  <div class="role"><small>Signed in as</small><div style="overflow-wrap:anywhere">${esc(S.me.email)}</div><div class="row" style="margin-top:8px;gap:12px"><a href="#" data-act="chpw">Change password</a><a href="#" data-act="signout">Sign out</a></div></div>
</aside><main id="main">${inner}</main></div>`;
}

async function render(reload) {
  if (reload) { if (isIns() && ['dashboard', 'people'].includes(view())) await loadAll(); else await loadTeam(); }
  const v = view();
  R.innerHTML = shell(V[v]());
  after[v]?.();
}

// ---------- screens: sign-in and password ----------
function loginScreen(msg) {
  R.innerHTML = `<div class="center"><form class="box" data-form="login"><div class="brand" style="padding:0;margin-bottom:12px"><span class="mark" aria-hidden="true">NV</span><div><b>New Ventures</b><small>Fuqua · Team tracker</small></div></div>
  <h1 style="font-size:22px">Sign in</h1>
  <label for="em">Email</label><input id="em" type="email" autocomplete="username" required>
  <label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required>
  ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
  <div style="margin-top:18px"><button class="btn pri" style="width:100%;justify-content:center">Sign in</button></div>
  <p class="lock" style="margin-bottom:0">Your instructor sends your first password. Forgot it? Ask your instructor to reset it.</p></form></div>`;
}
function pwScreen(first) {
  R.innerHTML = `<div class="center"><form class="box" data-form="pw"><h1 style="font-size:22px">${first ? 'Choose your own password' : 'Change password'}</h1>
  <p class="sub">${first ? 'You signed in with a temporary password. Pick a new one to continue.' : ''} At least 10 characters.</p>
  <label for="np1">New password</label><input id="np1" type="password" autocomplete="new-password" minlength="10" required>
  <label for="np2">Type it again</label><input id="np2" type="password" autocomplete="new-password" minlength="10" required>
  <div id="pwerr"></div>
  <div class="row" style="margin-top:18px">${first ? '' : '<a href="#" class="btn" data-act="cancelpw">Cancel</a>'}<button class="btn pri">Save password</button></div></form></div>`;
}
function noAccess() {
  R.innerHTML = `<div class="center"><div class="box"><h1 style="font-size:22px">No class access</h1><p>This login isn't on a class roster yet. Ask your instructor to add you.</p><button class="btn" data-act="signout">Sign out</button></div></div>`;
}

// ---------- views ----------
const V = {};
const after = {};

V.home = () => {
  const W = curWeek(), t = team(), n = N();
  const ivw = S.ivs.filter(i => i.week === W && counts(i)).length;
  const tW = testOf(W), entry = S.pull.find(p => p.week === W), hyp = entry || latestBefore(W + 1);
  const ueRow = [...S.ue].sort((a, b) => b.week - a.week)[0], u = ueCalc(ueRow?.data);
  const names = S.members.map(m => m.name || m.email.split('@')[0]).join(', ');
  const head = `<h1>${esc(t.name)}</h1><p class="sub">${esc(t.venture || 'Add a one-line description on the Team page')} · ${esc(names)}</p>`;
  if (W === 0) return head + `<div class="box quote"><h3>The course starts Thursday, ${fmtD(startDate())}</h3><p style="margin:0">Before then: fill in your team page, write your starting PULL hypothesis, and put first guesses into unit economics.</p></div>
  <div class="box"><ul class="due">
   <li><div><a href="#team">1. Team page: venture, how you work, why this team</a></div>${t.venture ? '<span class="tag ok">Started</span>' : '<span class="tag">Not yet</span>'}</li>
   <li><div><a href="#pull">2. Starting PULL hypothesis</a></div>${entry?.submitted_at ? '<span class="tag ok">Submitted</span>' : entry ? '<span class="tag warn">Draft</span>' : '<span class="tag">Not yet</span>'}</li>
   <li><div><a href="#math">3. First guesses for unit economics</a></div>${ueStarted(ueRow?.data) ? '<span class="tag ok">Started</span>' : '<span class="tag">Not yet</span>'}</li></ul></div>
  ${hyp ? `<div class="box quote"><h3>Current PULL hypothesis</h3>${pullSent(hyp)}</div>` : ''}`;
  const nxt = W < S.cohort.weeks ? testOf(W + 1) : null;
  return head + `<div class="grid3">
 <a class="box card" href="#interviews"><div class="k">Interviews this week</div><div class="result">${ivw} <span class="of">of ${n}</span></div><div class="meter"><i style="width:${Math.min(100, ivw / n * 100)}%"></i></div><div class="lock">${Math.max(0, n - ivw)} to go by Wed ${dueWed(W)}</div></a>
 <a class="box card" href="#experiments"><div class="k">This week's test</div><div style="font-weight:600;font-size:17px;line-height:1.35;margin:4px 0 10px">${esc(tW?.name || 'No test set up')}</div>${res(tW)} <span class="lock">ends by Wed</span></a>
 <a class="box card" href="#math"><div class="k">LTV : CAC</div><div class="result">${ueStarted(ueRow?.data) ? u.ratio.toFixed(1) + '×' : '—'}</div><div style="margin-top:8px">${!ueStarted(ueRow?.data) ? '<span class="tag">Not started</span>' : u.ratio >= 3 ? '<span class="tag ok">3× or more</span>' : '<span class="tag warn">Below 3×</span>'} <span class="lock">${measured(ueRow?.data)} of 6 measured</span></div></a>
</div>
<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));margin-bottom:16px">
 <div class="box"><h3>This week, in order</h3><ul class="due">
  <li><div><a href="#interviews">1. ${n} target-customer interviews</a><span class="when">Through Wed</span></div><span class="tag ${ivw >= n ? 'ok' : 'warn'}">${ivw} of ${n}</span></li>
  <li><div><a href="#experiments">2. Run the Week ${W} test</a><span class="when">Launched Thu, must end by Wed</span></div>${!tW ? '<span class="tag bad">Not set up</span>' : tW.closed_at ? '<span class="tag ok">Ended</span>' : '<span class="tag warn">Running</span>'}</li>
  <li><div><a href="#experiments">3. Close out the Week ${W} test</a><span class="when">Before writing the entry</span></div>${tW?.closed_at ? '<span class="tag ok">Done</span>' : '<span class="tag">Not yet</span>'}</li>
  <li><div><a href="#pull">4. Submit the Week ${W} PULL entry</a><span class="when">Wed ${dueWed(W)}, 11:59pm</span></div>${entry?.submitted_at ? '<span class="tag ok">Submitted</span>' : entry ? '<span class="tag warn">Draft</span>' : '<span class="tag">Not started</span>'}</li>
  <li><div><span style="font-weight:500">5. Coaching session</span><span class="when">Thu, in class</span></div><span class="tag">Thursday</span></li>
  ${W < S.cohort.weeks ? `<li><div><a href="#experiments">6. Set up the Week ${W + 1} test</a><span class="when">Thu, right after coaching</span></div>${nxt ? '<span class="tag ok">Set up</span>' : '<span class="tag">Next</span>'}</li>` : ''}</ul></div>
 <div class="box quote"><div class="row spread"><h3 style="margin:0">Current PULL hypothesis</h3><span class="lock">${hyp ? wkName(hyp.week) + (hyp.submitted_at ? '' : ' draft') : ''}</span></div>${hyp ? pullSent(hyp) : '<p class="lock">No hypothesis yet.</p>'}<div style="margin-top:14px"><a href="#pull" class="btn">Open journal</a></div></div>
</div>`;
};

// ----- PULL journal -----
function pullDraft() {
  const W = curWeek();
  if (S.draft && S.draft.week === W) return S.draft;
  const e = S.pull.find(p => p.week === W), prev = latestBefore(W);
  S.draft = e ? { ...e } : { week: W, ...Object.fromEntries(K.map(k => [k, prev?.[k] || ''])), learned: '', evidence: [], plan: '', decisions: '', short_reason: '' };
  return S.draft;
}
const ind = (d, prev, k) => !prev ? '' : (d[k] || '').trim() !== (prev[k] || '').trim()
  ? `<span class="tag warn">Changed from ${wkName(prev.week)}</span>${ro(d.week) ? '' : ` <button class="back" style="min-height:0;padding:0 0 0 6px;font-size:13px" data-act="revert" data-k="${k}">Revert</button>`}`
  : `<span class="lock">Same as ${wkName(prev.week)}</span>`;

V.pull = () => {
  const tabs = `<div class="tabs" role="tablist"><button role="tab" aria-selected="${S.tab === 'journal'}" class="${S.tab === 'journal' ? 'on' : ''}" data-act="tab" data-v="journal">Journal</button><button role="tab" aria-selected="${S.tab === 'timeline'}" class="${S.tab === 'timeline' ? 'on' : ''}" data-act="tab" data-v="timeline">Timeline</button></div>`;
  const head = `<h1>PULL journal</h1><p class="sub">Each Wednesday entry reports what this week's test and interviews showed, and sets the hypothesis for next week. Entries lock after Thursday coaching.</p>`;
  if (S.tab === 'timeline') {
    if (!S.pull.length) return head + tabs + '<p class="lock">No entries yet.</p>';
    const P = S.pull;
    return head + tabs + `<div class="scroll"><table><thead><tr><th>Field</th>${P.map(p => `<th>${p.week ? 'Week ' + p.week : 'Start'}${p.submitted_at ? '' : ' (draft)'}</th>`).join('')}</tr></thead><tbody>${K.map((k, i) => `<tr><th>${F[i]}</th>${P.map((p, j) => `<td class="${j && (p[k] || '').trim() !== (P[j - 1][k] || '').trim() ? 'chg' : ''}">${esc(p[k])}</td>`).join('')}</tr>`).join('')}<tr><th>That week's test</th>${P.map(p => { const e = testOf(p.week); return `<td>${e ? `<div style="margin-bottom:4px">${esc(e.name)}</div>${res(e)}` : '<span class="lock">No test</span>'}</td>`; }).join('')}</tr></tbody></table></div><p class="lock">Highlighted cells changed from the prior week. Read across: did the hypothesis change after a fail, and hold after a pass?</p>`;
  }
  const W = curWeek(), d = pullDraft(), prev = latestBefore(W), dis = ro(W) ? 'disabled' : '';
  const n = S.ivs.filter(i => i.week === W && counts(i)).length, tW = testOf(W), closed = W === 0 || !!tW?.closed_at;
  const filled = K.every(k => (d[k] || '').trim());
  const short = W > 0 && n < N();
  const ueOk = W === 0 || S.ue.some(u => u.week === W);
  const canSubmit = closed && filled && (!short || (d.short_reason || '').trim());
  const sub = !!d.submitted_at;
  const wIvs = S.ivs.filter(i => i.week === W);
  const earlier = S.pull.filter(p => p.week !== W).sort((a, b) => b.week - a.week);
  return head + tabs + `<div class="two"><div><div class="box"><div class="row spread"><h2 style="margin:0">${W ? `Week ${W} entry` : 'Starting hypothesis'}</h2><div class="row"><span class="saved" id="savest">${d.id ? 'Saved' : 'Not saved yet'}</span>${sub ? '<span class="tag ok">Submitted</span>' : W ? `<span class="tag warn">Due Wed ${dueWed(W)}, 11:59pm</span>` : ''}</div></div>
 ${isIns() ? '<div class="box" style="margin:14px 0 0">Instructor view: read only.</div>' : isLocked(W) ? '<div class="box" style="margin:14px 0 0">This week is locked.</div>' : prev ? `<div class="box" style="margin:14px 0 0"><b>Pre-filled from your ${wkName(prev.week)} entry.</b> Change only what this week's evidence changed. Edited fields are marked, and the timeline highlights them. If nothing changed, leave them and explain why in "What we learned."</div>` : ''}
 ${K.map((k, i) => `<div class="row spread" style="margin-top:18px"><label for="p_${k}" style="margin:0">${F[i]}</label><span id="ind_${k}">${ind(d, prev, k)}</span></div><p class="hint" id="h_${k}" style="margin-top:4px">${H[i]}</p><div class="lf"><span id="l_${k}">${L[i]}</span><textarea id="p_${k}" data-pf="${k}" rows="2" aria-describedby="l_${k} h_${k}" ${dis}>${esc(d[k])}</textarea></div>`).join('')}
 ${W ? `<p class="sect">What changed</p>
 <label for="p_learned">What we learned this week, and why it changed</label><p class="hint" id="h_learned">Start with the Week ${W} test result, then the interviews. Say what you dropped as well as what you added.</p><textarea id="p_learned" data-pf="learned" aria-describedby="h_learned" placeholder="Close out the Week ${W} test first: its result goes here." ${dis}>${esc(d.learned)}</textarea>
 <label>Evidence</label><p class="hint">Tap the interviews that drove this entry.</p><div class="row">${wIvs.length ? wIvs.map(v => `<button class="tag ${d.evidence.includes(v.code) ? 'link' : 'off'}" data-act="ev" data-code="${v.code}" ${dis} aria-pressed="${d.evidence.includes(v.code)}">${v.code}</button>`).join('') : '<span class="lock">No interviews logged this week yet.</span>'}${tW ? `<a class="tag link" href="#experiments" data-act="openex" data-id="${tW.id}">Week ${W} test · ${tW.closed_at ? (passed(tW) ? 'Pass' : 'Fail') : 'Running'}</a>` : ''}</div>` : ''}
 <p class="sect">Next week</p>
 <label for="p_plan">Plan for Week ${W + 1}</label><p class="hint" id="h_plan">Who you'll interview (${N()} minimum, whatever the test) and the test you'll propose. Aim it at the weakest part of this hypothesis. You'll refine it in Thursday coaching and launch it right after.</p><textarea id="p_plan" data-pf="plan" aria-describedby="h_plan" ${dis}>${esc(d.plan)}</textarea>
 <label for="p_decisions">Other decisions</label><p class="hint" id="h_dec">Choices about the team, process or scope that aren't part of the hypothesis itself.</p><textarea id="p_decisions" data-pf="decisions" aria-describedby="h_dec" ${dis}>${esc(d.decisions)}</textarea>
 ${short ? `<div class="box" style="margin:18px 0 0;background:var(--warnbg)"><b>${n} of ${N()} interviews counted.</b> You can submit short, but you must explain the gap. It shows on the instructor dashboard.<label for="p_short_reason">Why are you short this week?</label><textarea id="p_short_reason" data-pf="short_reason" rows="2" ${dis}>${esc(d.short_reason)}</textarea></div>` : ''}
 </div></div>
 <aside class="sticky"><div class="box quote"><h3>Your hypothesis as a sentence</h3><div id="psent" aria-live="polite">${pullSent(d)}</div><p class="lock" style="margin-bottom:0">Updates as you type. If it doesn't read cleanly, the hypothesis probably isn't sharp yet.</p></div>
 <div class="box"><h3>Before you submit</h3><ul class="check">
 ${W ? `<li><span>Week ${W} test closed out<span class="lock" style="display:block">Required. Its result feeds this entry.</span></span>${closed ? '<span class="tag ok">Done</span>' : '<span class="tag bad">Not yet</span>'}</li>` : ''}
 <li>All PULL fields filled <span id="chkfill">${filled ? '<span class="tag ok">Done</span>' : '<span class="tag bad">Not yet</span>'}</span></li>
 ${W ? `<li><span>${N()} target interviews<span class="lock" style="display:block">Short is allowed with a reason</span></span><span class="tag ${short ? 'warn' : 'ok'}">${n} of ${N()}</span></li>
 <li>Unit economics updated ${ueOk ? '<span class="tag ok">Done</span>' : '<span class="tag warn">Not yet</span>'}</li>` : ''}</ul>
 ${sub ? `<div style="margin-top:12px"><span class="tag ok">Submitted ${new Date(d.submitted_at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span><p class="lock">You can keep editing until it locks after Thursday coaching.</p></div>`
   : ro(W) ? '' : `<button class="btn pri" data-act="submitpull" ${canSubmit ? '' : 'disabled'} style="width:100%;justify-content:center;margin-top:12px">Submit ${wkName(W)}</button><p class="lock" style="margin:8px 0 0;text-align:center">${canSubmit ? 'Ready. You can still edit after submitting, until it locks.' : !closed ? `Locked until the Week ${W} test is closed out.` : !filled ? 'Fill in all five PULL fields.' : 'Give a reason for being short on interviews.'}</p>`}</div></aside></div>
 ${earlier.length ? `<h2>Earlier weeks</h2>${earlier.map(p => { const e = testOf(p.week); return `<details><summary><b>${p.week ? 'Week ' + p.week + ' entry' : 'Starting hypothesis'}</b><span class="row" style="gap:6px">${e ? res(e) : ''}${p.submitted_at ? '<span class="tag">Submitted</span>' : '<span class="tag warn">Never submitted</span>'}</span></summary><div>${e ? `<div class="box" style="margin:0 0 14px"><div class="row spread"><div><div class="k">Week ${e.week} test · ${e.method === 'iv' ? 'Interviews' : 'Practical'}</div><b>${esc(e.name)}</b></div>${res(e)}</div><p class="lock" style="margin:6px 0 0">Kill line: ${e.pass} of ${e.n} (${esc(lc(e.action))}). <a href="#experiments" data-act="openex" data-id="${e.id}">Open test</a></p></div>` : ''}${pullDl(p)}${p.learned ? `<p><b>What we learned:</b> ${esc(p.learned)}</p>` : ''}${p.evidence?.length ? `<p><b>Evidence:</b> ${p.evidence.map(esc).join(', ')}</p>` : ''}${p.plan ? `<p><b>Plan for next week:</b> ${esc(p.plan)}</p>` : ''}${p.decisions ? `<p><b>Decisions:</b> ${esc(p.decisions)}</p>` : ''}${p.short_reason ? `<p><b>Short on interviews because:</b> ${esc(p.short_reason)}</p>` : ''}</div></details>`; }).join('')}` : ''}`;
};

const PULL_COLS = [...K, 'learned', 'evidence', 'plan', 'decisions', 'short_reason'];
let pullSaving = Promise.resolve();
async function savePull() {
  const d = S.draft; if (!d || ro(d.week)) return;
  const st = document.getElementById('savest'); if (st) { st.textContent = 'Saving…'; st.className = 'saved busy'; }
  const row = Object.fromEntries(PULL_COLS.map(c => [c, d[c]]));
  const q = d.id ? sb.from('pull_entries').update(row).eq('id', d.id).select().single()
    : sb.from('pull_entries').upsert({ team_id: S.teamId, week: d.week, ...row }, { onConflict: 'team_id,week' }).select().single();
  const { data, error } = await q;
  const st2 = document.getElementById('savest');
  if (error) { if (st2) { st2.textContent = 'Not saved'; st2.className = 'saved err'; } fail(error, 'Could not save'); return; }
  d.id = data.id; d.submitted_at = data.submitted_at;
  const i = S.pull.findIndex(p => p.id === data.id); if (i >= 0) S.pull[i] = data; else { S.pull.push(data); S.pull.sort((a, b) => a.week - b.week); }
  if (st2) { st2.textContent = 'Saved'; st2.className = 'saved'; }
}
const savePullSoon = debounce(() => { pullSaving = pullSaving.then(savePull); }, 900);

// ----- Interviews -----
V.interviews = () => {
  if (S.ivSel !== null) return ivDetail(S.ivSel);
  const W = curWeek(), n = S.ivs.filter(i => i.week === W && counts(i)).length;
  return `<div class="row spread"><div><h1>Interview log</h1><p class="sub">${S.ivs.length} logged · ${n} of ${N()} counted this week</p></div>${isIns() ? '' : '<button class="btn pri" data-act="newiv">+ Log interview</button>'}</div>
 ${S.ivs.length ? `<table class="stack"><thead><tr><th>ID</th><th>Date</th><th>Interviewee</th><th>Conducted by</th><th>Week</th><th>Target match</th><th>Counts toward ${N()}</th><th>Test criterion</th><th>PULL scorecard</th></tr></thead><tbody>${S.ivs.map(v => `<tr class="click" data-act="openiv" data-id="${v.id}" tabindex="0"><td>${v.code}</td><td>${v.held_on ? fmtD(new Date(v.held_on + 'T12:00')) : '—'}</td><td>${esc(v.interviewee)}</td><td>${esc(v.conducted_by)}</td><td>${v.week}</td><td>${v.target_match || '—'}</td><td>${counts(v) ? '<span class="tag ok">Yes</span>' : `<span class="tag warn">No</span><div class="lock">${whyNot(v)}</div>`}</td><td>${v.criterion === 1 ? '<span class="tag ok">Meets it</span>' : v.criterion === 0 ? '<span class="tag">Doesn\'t</span>' : '<span class="lock">n/a</span>'}</td><td style="white-space:nowrap">${dots(v.scores)}</td></tr>`).join('')}</tbody></table>` : '<div class="box">No interviews logged yet.</div>'}
 <p class="lock" style="margin-top:10px">Scorecard dots, in order: Project, Unavoidable, Looking, Lacking. <span class="dot"></span>confirmed <span class="dot bad"></span>contradicted <span class="dot idle"></span>didn't come up. An interview counts toward the weekly ${N()} when it's with the target customer, all four scorecard elements are marked, and every confirmed or contradicted element has a quote.</p>`;
};
function ivDetail(sel) {
  const isNew = sel === 'new', W = curWeek();
  const v = isNew ? { code: 'New', week: W, held_on: new Date().toLocaleDateString('en-CA'), interviewee: '', location: '', conducted_by: S.me.name || '', target_match: null, scores: ['', '', '', ''], quotes: ['', '', '', ''], criterion: null, criterion_quote: '', transcript: '', surprises: '', notes: '' } : S.ivs.find(i => i.id === sel);
  if (!v) { S.ivSel = null; return V.interviews(); }
  const dis = ro(v.week) ? 'disabled' : '';
  const hyp = S.pull.find(p => p.week === v.week - 1) || latestBefore(v.week + 1);
  const te = testOf(v.week);
  const tbox = te && te.method === 'iv' ? `<h2>Week ${v.week} test</h2><div class="box"><p style="margin-top:0"><b>Criterion:</b> ${esc(te.action)}</p><div class="seg"><label><input type="radio" name="crit" value="1" ${v.criterion === 1 ? 'checked' : ''} ${dis}><span>Meets it</span></label><label><input type="radio" name="crit" value="0" ${v.criterion === 0 ? 'checked' : ''} ${dis}><span>Doesn't</span></label></div><input id="ivcq" style="margin-top:8px" placeholder="Quote that shows it" value="${esc(v.criterion_quote)}" ${dis}><p class="lock">This tallies into the Week ${v.week} test automatically.</p></div>`
    : `<div class="box" style="margin-top:18px">${te ? `<b>Week ${v.week} is a practical-test week.</b> This interview counts toward your ${N()} for the week, but isn't scored against the test.` : `No interview test is set up for Week ${v.week}. This interview still counts toward your ${N()}.`}</div>`;
  const weeks = Array.from({ length: S.cohort.weeks + 1 }, (_, w) => w).filter(w => w === v.week || !isLocked(w));
  return `<button class="back" data-act="back">← All interviews</button><h1>${esc(v.code)}${isNew ? ' · new interview' : ''}</h1><p class="sub">${wkName(v.week)} interview${isNew ? '' : ` · logged ${new Date(v.created_at).toLocaleDateString('en-US')}`}</p>
 <div class="box quote"><div class="k">The hypothesis you're testing</div>${hyp ? pullSent(hyp) : '<p class="lock">No PULL entry yet.</p>'}</div>
 <div class="grid"><div><label for="ivwho">Interviewee (role, company)</label><input id="ivwho" value="${esc(v.interviewee)}" ${dis}></div><div><label for="ivdate">Date</label><input id="ivdate" type="date" value="${esc(v.held_on || '')}" ${dis}></div><div><label for="ivwk">Course week</label><select id="ivwk" ${dis || (isNew ? '' : 'disabled')}>${weeks.map(w => `<option value="${w}" ${w === v.week ? 'selected' : ''}>${wkName(w)}</option>`).join('')}</select></div><div><label for="ivwhere">Where</label><input id="ivwhere" value="${esc(v.location)}" ${dis}></div><div><label for="ivby">Conducted by</label><input id="ivby" value="${esc(v.conducted_by)}" ${dis}></div><div><label for="ivmatch">Matches the target customer above?</label><select id="ivmatch" ${dis}><option value="" ${!v.target_match ? 'selected' : ''}>Choose…</option><option ${v.target_match === 'Yes' ? 'selected' : ''}>Yes</option><option ${v.target_match === 'No' ? 'selected' : ''}>No</option></select></div></div>
 ${tbox}
 <label for="ivtr">Transcript</label><textarea id="ivtr" rows="6" placeholder="Paste transcript" ${dis}>${esc(v.transcript)}</textarea>
 <h2>PULL scorecard</h2><p class="hint">Mark all four. Confirmed and contradicted each need a quote from the transcript.</p><div class="box">${SCN.map((f, j) => `<div class="sc"><b>${f}</b><div><div class="seg">${[['c', 'Confirmed'], ['x', 'Contradicted'], ['n', "Didn't come up"]].map(([k, t]) => `<label><input type="radio" name="s${j}" value="${k}" ${v.scores[j] === k ? 'checked' : ''} ${dis}><span>${t}</span></label>`).join('')}</div><input id="q${j}" style="margin-top:8px" placeholder="Supporting quote (required if confirmed or contradicted)" value="${esc(v.quotes[j])}" ${dis}></div></div>`).join('')}</div>
 <label for="ivsur">Surprises: anything outside the current hypothesis</label><textarea id="ivsur" ${dis}>${esc(v.surprises)}</textarea>
 <label for="ivnotes">Other notes</label><textarea id="ivnotes" ${dis}>${esc(v.notes)}</textarea>
 ${dis ? '' : `<div class="row spread" style="margin-top:14px"><div class="row"><button class="btn pri" data-act="saveiv">Save interview</button><span class="lock">Saves even if incomplete. The log shows whether it counts toward your ${N()}.</span></div>${isNew ? '' : '<button class="btn danger" data-act="deliv">Delete</button>'}</div>`}`;
}
async function saveIv() {
  const g = id => document.getElementById(id), isNew = S.ivSel === 'new';
  const row = {
    interviewee: g('ivwho').value.trim(), held_on: g('ivdate').value || null, location: g('ivwhere').value.trim(), conducted_by: g('ivby').value.trim(),
    target_match: g('ivmatch').value || null,
    scores: [0, 1, 2, 3].map(j => document.querySelector(`input[name=s${j}]:checked`)?.value || ''),
    quotes: [0, 1, 2, 3].map(j => g('q' + j).value.trim()),
    transcript: g('ivtr').value, surprises: g('ivsur').value, notes: g('ivnotes').value,
  };
  const cr = document.querySelector('input[name=crit]:checked'); if (cr) row.criterion = +cr.value;
  if (g('ivcq')) row.criterion_quote = g('ivcq').value.trim();
  if (!row.interviewee) return toast('Add who you interviewed.');
  const q = isNew ? sb.from('interviews').insert({ ...row, team_id: S.teamId, week: +g('ivwk').value }) : sb.from('interviews').update(row).eq('id', S.ivSel);
  const { error } = await q;
  if (fail(error, 'Could not save interview')) return;
  toast('Interview saved'); S.ivSel = null; await render(true);
}

// ----- Weekly tests -----
function nextTestWeek() {
  const W = Math.max(1, curWeek());
  if (!testOf(W) && !isLocked(W)) return W;
  if (W + 1 <= S.cohort.weeks && !testOf(W + 1)) return W + 1;
  return null;
}
V.experiments = () => {
  if (S.exSel !== null) return exDetail(S.exSel);
  const nw = nextTestWeek();
  return `<div class="row spread"><div><h1>Weekly tests</h1><p class="sub">One test every week. Launch it Thursday right after coaching; it must end and be closed out by Wednesday, before the PULL entry. Shorter tests are fine.</p></div>${!isIns() && nw ? `<div style="text-align:right"><button class="btn pri" data-act="newex" data-w="${nw}">+ Set up Week ${nw} test</button><div class="lock" style="margin-top:4px">Launch Thu, after coaching</div></div>` : ''}</div>
 <div class="box quote"><b>How tests work.</b> Each week's test can be discovery interviews or a practical test (landing page, pre-sale, pilot offer, concierge run). Practical tests give stronger evidence, so expect to move toward them in later weeks. Every week: at least ${N()} interviews with the target customer, whatever the test. Weeks run Thursday to Wednesday.</div>
 ${S.tests.length ? `<table class="stack"><thead><tr><th>Week</th><th>Test</th><th>Method</th><th>Tests</th><th>Kill line</th><th>Result</th></tr></thead><tbody>${S.tests.map(e => `<tr class="click" data-act="openex" data-id="${e.id}" tabindex="0"><td>${e.week}</td><td>${esc(e.name)}</td><td>${e.method === 'iv' ? 'Interviews' : 'Practical'}</td><td>${esc(e.element)}</td><td>${e.pass} of ${e.n}</td><td>${res(e)}</td></tr>`).join('')}</tbody></table>` : '<div class="box">No tests set up yet.</div>'}`;
};
function exDetail(sel) {
  const isNew = sel === 'new';
  if (isNew && !S.newEx) S.newEx = { week: nextTestWeek() || 1, method: 'iv', kind: KINDS[0], name: '', element: 'Unavoidable', prediction: '', action: '', n: N(), pass: '', design: '', measures: [] };
  const e = isNew ? S.newEx : S.tests.find(t => t.id === sel);
  if (!e) { S.exSel = null; return V.experiments(); }
  const dis = isNew ? '' : 'disabled';
  const UEsel = `<label>Unit economics numbers this test measures</label><p class="hint">Pick the guesses this test will replace with a measured number. Optional, but most practical tests should measure at least one.</p><div class="row">${UE.map(([k, l]) => `<label style="font-weight:400;margin:0;display:flex;gap:6px;align-items:center"><input type="checkbox" data-meas="${k}" style="width:auto" ${dis} ${(e.measures || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>`;
  const method = `<label for="xM">Method</label><select id="xM" data-act="xmethod" ${dis}><option value="iv" ${e.method === 'iv' ? 'selected' : ''}>Discovery interviews</option><option value="prac" ${e.method === 'prac' ? 'selected' : ''}>Practical test</option></select>
 ${e.method === 'prac' ? `<label for="xKind">Type of practical test</label><select id="xKind" ${dis}>${KINDS.map(k => `<option ${k === e.kind ? 'selected' : ''}>${k}</option>`).join('')}</select>
 <label for="xd">How the test works</label><p class="hint" id="hxd">What you'll build or offer, exactly what people see (including any price), how you'll reach them, and the dates it runs. Someone outside the team should be able to rerun it from this description.</p><textarea id="xd" aria-describedby="hxd" rows="4" ${dis}>${esc(e.design)}</textarea>${UEsel}`
    : `<label for="xd">Who you'll interview and how you'll ask</label><p class="hint" id="hxd">Where you'll find them, and the question that gets at the criterion without leading. Ask about the last time it happened, not whether they'd want a fix.</p><textarea id="xd" aria-describedby="hxd" rows="3" ${dis}>${esc(e.design)}</textarea>`}`;
  const kill = e.method === 'iv'
    ? `<h3 style="margin-top:16px">Kill line</h3><label for="xAct">What counts as a yes</label><p class="hint">Something they did, not something they said. "Spent $X or N hours on it" beats "says it's frustrating".</p><input id="xAct" ${dis} value="${esc(e.action)}"><div class="grid"><div><label for="xN">Target-customer interviews (${Math.max(5, N())} minimum)</label><input id="xN" type="number" min="5" ${dis} value="${esc(e.n)}"></div><div><label for="xPass">Minimum yeses to pass</label><input id="xPass" type="number" min="1" ${dis} value="${esc(e.pass)}"></div></div>`
    : `<h3 style="margin-top:16px">Kill line</h3><div class="grid"><div><label for="xAct">Action measured</label><input id="xAct" ${dis} value="${esc(e.action)}"></div><div><label for="xN">People exposed</label><input id="xN" type="number" min="1" ${dis} value="${esc(e.n)}"></div><div><label for="xPass">Minimum to pass</label><input id="xPass" type="number" min="1" ${dis} value="${esc(e.pass)}"></div></div><p class="lock">Separate from the test: ${N()} target-customer interviews are still due this week.</p>`;
  const setup = `<div class="box"><div class="row spread"><h2 style="margin:0">Setup · Thursday, after coaching</h2>${isNew ? '' : '<span class="lock">Locked on save</span>'}</div>
 <div class="grid"><div><label for="xName">Test name</label><input id="xName" ${dis} value="${esc(e.name)}"></div><div><label for="xEl">PULL element tested</label><select id="xEl" ${dis}>${F.map(x => `<option ${x === e.element ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
 ${method}<label for="xPred">Prediction</label><p class="hint">The result you expect and why. This is the outcome, not the setup.</p><input id="xPred" ${dis} value="${esc(e.prediction)}">${kill}
 ${isNew ? '<div id="xerr"></div><div class="row" style="margin-top:14px"><button class="btn pri" data-act="saveex">Save and lock setup</button><span class="lock">Once saved, the setup can\'t be changed.</span></div>' : ''}</div>`;
  const top = `<button class="back" data-act="back">← All tests</button>`;
  if (isNew) return top + `<h1>Set up Week ${e.week} test</h1><p class="sub">Launch Thursday right after coaching, using the plan in your last PULL entry. It must end by Wednesday. Choose discovery interviews or a practical test.</p>` + setup;
  const t = tally(e), open = !e.closed_at, cdis = (open && !ro(e.week)) ? '' : 'disabled';
  const notLaunched = new Date() < weekStart(e.week);
  const out = e.method === 'iv'
    ? `<div class="grid"><div><label>Target-customer interviews logged</label><input disabled value="${t.reached}"></div><div><label>Met the criterion</label><input disabled value="${t.got}"></div></div><p class="lock">Tallied from Week ${e.week} interviews in the log. Can't be typed in.</p>`
    : `<div class="grid"><div><label for="xr">People actually reached</label><input id="xr" type="number" min="0" value="${e.reached ?? ''}" ${cdis}></div><div><label for="xg">Took the action</label><input id="xg" type="number" min="0" value="${e.got ?? ''}" ${cdis}></div></div>`;
  return top + `<h1>Week ${e.week}: ${esc(e.name)}</h1><p class="sub">${e.method === 'iv' ? 'Interview test' : 'Practical test' + (e.kind ? ' · ' + esc(e.kind) : '')}</p>` + setup +
    (notLaunched && open ? `<div class="box quote"><b>Launches Thursday ${fmtD(weekStart(e.week))}, right after coaching.</b> Close-out is due by Wednesday ${dueWed(e.week)}.${isIns() ? '' : ' <button class="btn danger" data-act="delex" style="margin-left:8px">Delete and redo setup</button>'}</div>` : '') +
    `<div class="box"><h2 style="margin:0 0 4px">Close-out · by Wednesday, before the PULL entry</h2>${out}
 <div id="xres" style="margin:16px 0"></div>
 ${e.method === 'prac' ? `<label for="xev">Evidence (link to screenshot, export or analytics)</label><input id="xev" value="${esc(e.evidence)}" ${cdis}>` : ''}
 <label for="xsur">What surprised you?</label><textarea id="xsur" ${cdis}>${esc(e.surprise)}</textarea>
 <label for="xmean">What it means for the PULL hypothesis</label><textarea id="xmean" ${cdis}>${esc(e.meaning)}</textarea>
 <p class="lock">This answer carries into the Week ${e.week} PULL entry, under "What we learned."</p>
 ${e.measures?.length ? `<div class="box"><b>Unit economics.</b> This test measures ${e.measures.map(k => UE.find(u => u[0] === k)[1].toLowerCase()).join(' and ')}. ${e.measures.includes('conv') ? (open ? 'On close-out, the measured share who buy replaces the guess on the Unit economics page, with this test as the source.' : 'The measured share who buy was saved to Unit economics.') : ''} Update the other numbers on the <a href="#math">Unit economics</a> page and mark them measured.</div>` : ''}
 ${!cdis ? '<div class="row"><button class="btn" data-act="draftex">Save draft</button><button class="btn pri" data-act="closeex">Close out test</button><span class="lock">Closing locks the result.</span></div>' : open ? '' : `<span class="tag ok">Closed ${new Date(e.closed_at).toLocaleDateString('en-US')}</span>`}</div>`;
}
after.experiments = () => calc();
function calc() {
  const o = document.getElementById('xres'); if (!o || S.exSel === 'new') return;
  const e = S.tests.find(t => t.id === S.exSel); if (!e) return;
  let r, g;
  if (e.method === 'iv') ({ reached: r, got: g } = tally(e));
  else { const xr = document.getElementById('xr').value, xg = document.getElementById('xg').value; if (xr === '' || xg === '') { o.innerHTML = '<p class="lock">Enter results to see pass or fail against the kill line.</p>'; return; } r = +xr; g = +xg; }
  const ok = g >= e.pass;
  o.innerHTML = `<div class="result">${ok ? 'Pass' : 'Fail'} · ${g} of ${r}</div><div class="meter"><i style="width:${Math.min(100, g / e.n * 100)}%"></i><b style="left:${Math.min(100, e.pass / e.n * 100)}%"></b></div><p class="lock">Kill line: ${e.pass} of ${e.n}. Marked automatically.${r < e.n ? ` Reached ${r} of ${e.n} planned.` : ''}</p>`;
}
async function saveEx() {
  const g = id => document.getElementById(id), v = id => (g(id)?.value || '').trim(), e = S.newEx;
  const miss = [['xName', 'test name'], ['xd', 'how the test works'], ['xPred', 'prediction'], ['xAct', 'what counts as a yes'], ['xN', 'number of people'], ['xPass', 'minimum to pass']].filter(([id]) => !v(id)).map(x => x[1]);
  const m = g('xM').value;
  if (m === 'iv' && v('xN') && +v('xN') < 5) miss.push('at least 5 interviews');
  if (v('xPass') && v('xN') && +v('xPass') > +v('xN')) miss.push('a minimum no bigger than the total');
  if (miss.length) { g('xerr').innerHTML = `<div class="err"><b>Still needed:</b> ${miss.join(', ')}.</div>`; return; }
  const row = { team_id: S.teamId, week: e.week, method: m, kind: m === 'prac' ? g('xKind').value : '', name: v('xName'), element: g('xEl').value, design: v('xd'), prediction: v('xPred'), action: v('xAct'), n: +v('xN'), pass: +v('xPass'), measures: m === 'prac' ? [...document.querySelectorAll('[data-meas]:checked')].map(c => c.dataset.meas) : [] };
  const { data, error } = await sb.from('tests').insert(row).select().single();
  if (fail(error, 'Could not save test')) return;
  S.newEx = null; S.exSel = data.id; toast('Test saved and locked'); await render(true);
}
function closeFields(e) {
  const g = id => document.getElementById(id);
  const row = { surprise: g('xsur').value, meaning: g('xmean').value };
  if (e.method === 'prac') { row.evidence = g('xev').value; row.reached = g('xr').value === '' ? null : +g('xr').value; row.got = g('xg').value === '' ? null : +g('xg').value; }
  return row;
}
async function draftEx() {
  const e = S.tests.find(t => t.id === S.exSel);
  const { error } = await sb.from('tests').update(closeFields(e)).eq('id', e.id);
  if (!fail(error, 'Could not save')) { toast('Draft saved'); await render(true); }
}
async function closeEx() {
  const e = S.tests.find(t => t.id === S.exSel), row = closeFields(e);
  if (e.method === 'prac' && (row.reached == null || row.got == null)) { document.getElementById('xres').innerHTML = '<div class="err"><b>Enter both numbers</b> before closing out.</div>'; return; }
  if (!row.meaning.trim()) { document.getElementById('xres').innerHTML = '<div class="err"><b>Say what it means</b> for the PULL hypothesis before closing out.</div>'; return; }
  const { data, error } = await sb.from('tests').update({ ...row, closed_at: new Date().toISOString() }).eq('id', e.id).select().single();
  if (fail(error, 'Could not close out')) return;
  const t = tally(data);
  // carry the measured conversion into unit economics for that week
  if (data.method === 'prac' && data.measures.includes('conv') && t.reached > 0 && !isLocked(data.week)) {
    const base = S.ue.find(u => u.week === data.week)?.data || [...S.ue].filter(u => u.week < data.week).sort((a, b) => b.week - a.week)[0]?.data || blankUE();
    const d = structuredClone(base); d.conv = { v: +(t.got / t.reached * 100).toFixed(1), m: true, src: `Week ${data.week} test: ${t.got} of ${t.reached}` };
    const r = await sb.from('unit_econ').upsert({ team_id: S.teamId, week: data.week, data: d }, { onConflict: 'team_id,week' });
    fail(r.error, 'Test closed, but unit economics was not updated');
  }
  // carry the result into that week's PULL entry if "What we learned" is still empty
  const pe = S.pull.find(p => p.week === data.week);
  const learned = `Week ${data.week} test ${t.got >= data.pass ? 'passed' : 'failed'}: ${t.got} of ${t.reached} against a kill line of ${data.pass} of ${data.n}. ${data.meaning}`.trim();
  if (!isLocked(data.week) && (!pe || !pe.learned.trim())) {
    const r = pe ? await sb.from('pull_entries').update({ learned }).eq('id', pe.id)
      : await sb.from('pull_entries').insert({ team_id: S.teamId, week: data.week, learned, ...Object.fromEntries(K.map(k => [k, latestBefore(data.week)?.[k] || ''])) });
    fail(r.error, 'Test closed, but the PULL entry was not updated');
  }
  toast('Test closed out'); await render(true);
}

// ----- Team -----
V.team = () => {
  const t = team(), dis = isIns() ? '' : '';
  const me = S.members.find(m => m.user_id === S.user.id);
  return `<h1>Team</h1><p class="sub">Who's on the team, how to reach each other, and how you'll work together. Visible to your team and instructors only.</p>
 <div class="box"><h3>Venture</h3><div class="grid"><div><label for="tn">Team name</label><input id="tn" value="${esc(t.name)}" ${dis}></div><div><label for="tv">One-line description</label><input id="tv" value="${esc(t.venture)}" ${dis}></div></div></div>
 <h2>Members</h2><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>What they bring</th></tr></thead><tbody>${S.members.map(m => `<tr><td><b>${esc(m.name || '—')}</b></td><td><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></td><td style="white-space:nowrap">${esc(m.phone)}</td><td>${esc(m.brings)}</td></tr>`).join('')}</tbody></table>
 ${me ? `<div class="box" style="margin-top:16px"><h3>Your details</h3><div class="grid"><div><label for="mn">Name</label><input id="mn" value="${esc(me.name)}"></div><div><label for="mp">Phone</label><input id="mp" value="${esc(me.phone)}"></div></div><label for="mb">What you bring</label><input id="mb" value="${esc(me.brings)}" placeholder="Experience, skills or customer access you bring to this venture"><div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" data-act="saveme">Save my details</button></div></div>` : ''}
 <h2>How we work</h2><div class="box">
 <label for="tw1">When and where we meet each week</label><input id="tw1" value="${esc(t.meet)}" ${dis}>
 <label for="tw2">Main channel</label><input id="tw2" value="${esc(t.channel)}" ${dis}>
 <label for="tw3">How we make decisions</label><p class="hint">For example: the owner decides in their area; the team votes on hypothesis changes.</p><textarea id="tw3" rows="2" ${dis}>${esc(t.decide)}</textarea>
 <label for="tw4">What we do when someone falls behind</label><textarea id="tw4" rows="2" ${dis}>${esc(t.behind)}</textarea>
 <label for="tw5">Why this team for this problem</label><p class="hint">The edge you have: experience, access to customers, skills. This becomes your founder-fit answer.</p><textarea id="tw5" rows="2" ${dis}>${esc(t.why_us)}</textarea>
 <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn pri" data-act="saveteam">Save</button></div></div>`;
};
async function saveTeam() {
  const g = id => document.getElementById(id).value.trim();
  const row = { name: g('tn'), venture: g('tv'), meet: g('tw1'), channel: g('tw2'), decide: g('tw3'), behind: g('tw4'), why_us: g('tw5') };
  if (!row.name) return toast('The team needs a name.');
  const { data, error } = await sb.from('teams').update(row).eq('id', S.teamId).select().single();
  if (fail(error, 'Could not save')) return;
  S.teams[S.teams.findIndex(t => t.id === data.id)] = data; toast('Saved'); render();
}
async function saveMe() {
  const g = id => document.getElementById(id).value.trim();
  const { error } = await sb.from('members').update({ name: g('mn'), phone: g('mp'), brings: g('mb') }).eq('user_id', S.user.id);
  if (!fail(error, 'Could not save')) { toast('Saved'); S.me.name = g('mn'); await render(true); }
}

// ----- Unit economics -----
function ueWeek() { return Math.max(1, Math.min(curWeek(), S.cohort.weeks)); }
function ueData() {
  const w = ueWeek();
  if (S.ueDraft?.week === w) return S.ueDraft.data;
  const row = S.ue.find(u => u.week === w), prev = [...S.ue].filter(u => u.week < w).sort((a, b) => b.week - a.week)[0];
  S.ueDraft = { week: w, saved: !!row, data: structuredClone(row?.data || prev?.data || blankUE()) };
  for (const [k] of UE) S.ueDraft.data[k] ??= { v: '', m: false, src: '' };
  return S.ueDraft.data;
}
function ueOut(c) { return [['Contribution per sale', usd(c.contrib), Math.round(c.margin * 100) + '% margin'], ['Customer lifetime value', usd(c.ltv), 'contribution × purchases × years'], ['Cost to acquire a customer', usd(c.cac), 'reach cost ÷ share who buy'], ['Payback', c.payback ? c.payback.toFixed(1) + ' months' : '—', 'months of contribution to earn back CAC']].map(([a, b, d]) => `<div><div class="lock">${a}</div><div style="font-size:22px;font-weight:700">${b}</div><div class="lock">${d}</div></div>`).join(''); }
V.math = () => {
  const w = ueWeek(), d = ueData(), c = ueCalc(d), g = ueCalc(d, 1), dis = ro(w) ? 'disabled' : '';
  const first = [...S.ue].sort((a, b) => a.week - b.week)[0];
  return `<h1>Unit economics</h1><p class="sub">Six numbers, started in Week 1. Every number begins as a guess. Replace guesses with test results as the weeks go on. Each week keeps its own snapshot.</p>
 <div class="row spread" style="margin-bottom:12px"><span class="note" style="margin:0">Editing the Week ${w} snapshot${S.ueDraft.saved ? '' : ', pre-filled from your last one'}</span><span class="saved" id="uest">${S.ueDraft.saved ? 'Saved' : 'Not saved yet'}</span></div>
 <div class="grid"><div class="box"><h3>LTV : CAC</h3><div class="result" id="ueR">${c.ratio.toFixed(1)}×</div><p class="lock" id="ueRn">${c.ratio >= 3 ? 'Healthy: 3× or more.' : 'Below 3×. Watch this: find the number that moves it most.'}</p></div>
 <div class="box"><h3>Generous case</h3><div class="result" id="ueG">${g.ratio.toFixed(1)}×</div><p class="lock">Price +25%, cost −25%, customers stay 1.5× longer, reach costs half. <b>Kill line: under 3× here means change the business model this week.</b></p></div>
 <div class="box"><h3>Inputs measured</h3><div class="result" id="ueM">${measured(d)} of 6</div><p class="lock">Target: 4 of 6 by Week ${S.cohort.weeks}.</p></div></div>
 <div class="box"><div class="grid" id="ueOut" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))">${ueOut(c)}</div></div>
 <h2>Inputs</h2><table class="stack"><thead><tr><th>Number</th><th>Now</th><th>Guessed or measured</th><th>Source</th><th>First guess</th></tr></thead><tbody>${UE.map(([k, l, u, h]) => `<tr><td><b>${l}</b><div class="lock">${h}</div></td><td><input type="number" step="any" data-ue="${k}" value="${esc(d[k].v)}" aria-label="${l}${u === '%' ? ' (%)' : u === '$' ? ' ($)' : ''}" ${dis}></td><td><div class="seg"><label><input type="radio" name="m${k}" data-uem="${k}" value="g" ${!d[k].m ? 'checked' : ''} ${dis}><span>Guessed</span></label><label><input type="radio" name="m${k}" data-uem="${k}" value="m" ${d[k].m ? 'checked' : ''} ${dis}><span>Measured</span></label></div><div id="uew_${k}">${d[k].m && !d[k].src.trim() ? '<span class="tag bad" style="margin-top:6px">Add a source</span>' : ''}</div></td><td><input placeholder="Test, interview or source" data-ues="${k}" value="${esc(d[k].src)}" ${dis}></td><td class="n">${fmtU(u, first?.data?.[k]?.v)}</td></tr>`).join('')}</tbody></table>
 <p class="lock">A number counts as measured only with a source. Practical tests that measure the share who buy fill it in at close-out.</p>
 ${S.ue.length ? `<h2>Week by week</h2><div class="scroll"><table><thead><tr><th>Week</th><th class="n">Price</th><th class="n">Cost to deliver</th><th class="n">LTV</th><th class="n">CAC</th><th class="n">LTV : CAC</th><th class="n">Measured</th></tr></thead><tbody>${S.ue.map(r => { const x = ueCalc(r.data); return `<tr><td>${r.week}</td><td class="n">${fmtU('$', r.data.price?.v)}</td><td class="n">${fmtU('$', r.data.ctd?.v)}</td><td class="n">${usd(x.ltv)}</td><td class="n">${usd(x.cac)}</td><td class="n"><b>${x.ratio.toFixed(1)}×</b></td><td class="n">${measured(r.data)} of 6</td></tr>`; }).join('')}</tbody></table></div>` : ''}`;
};
async function saveUE() {
  const w = S.ueDraft.week; if (ro(w)) return;
  const st = document.getElementById('uest'); if (st) { st.textContent = 'Saving…'; st.className = 'saved busy'; }
  const { data, error } = await sb.from('unit_econ').upsert({ team_id: S.teamId, week: w, data: S.ueDraft.data }, { onConflict: 'team_id,week' }).select().single();
  const st2 = document.getElementById('uest');
  if (error) { if (st2) { st2.textContent = 'Not saved'; st2.className = 'saved err'; } fail(error, 'Could not save'); return; }
  S.ueDraft.saved = true;
  const i = S.ue.findIndex(u => u.week === w); if (i >= 0) S.ue[i] = data; else { S.ue.push(data); S.ue.sort((a, b) => a.week - b.week); }
  if (st2) { st2.textContent = 'Saved'; st2.className = 'saved'; }
}
const saveUESoon = debounce(saveUE, 900);
function ueRefresh() {
  const d = S.ueDraft.data, c = ueCalc(d), g = ueCalc(d, 1), $ = id => document.getElementById(id);
  $('ueR').textContent = c.ratio.toFixed(1) + '×'; $('ueRn').textContent = c.ratio >= 3 ? 'Healthy: 3× or more.' : 'Below 3×. Watch this: find the number that moves it most.';
  $('ueG').textContent = g.ratio.toFixed(1) + '×'; $('ueM').textContent = measured(d) + ' of 6'; $('ueOut').innerHTML = ueOut(c);
  for (const [k] of UE) $('uew_' + k).innerHTML = d[k].m && !d[k].src.trim() ? '<span class="tag bad" style="margin-top:6px">Add a source</span>' : '';
}

// ----- Instructor: all teams -----
function teamStatus(t, W) {
  const A = S.all, pull = A.pull.filter(p => p.team_id === t.id), ivs = A.ivs.filter(i => i.team_id === t.id), tests = A.tests.filter(e => e.team_id === t.id);
  const entry = pull.find(p => p.week === W), tW = testOf(W, tests), n = ivs.filter(i => i.week === W && counts(i)).length;
  // weeks the hypothesis has gone unchanged, counting back from the latest entry at or before W
  const ps = pull.filter(p => p.week <= W).sort((a, b) => b.week - a.week); let still = 0;
  for (let i = 0; i + 1 < ps.length && sameHyp(ps[i], ps[i + 1]); i++) still++;
  const ue = A.ue.filter(u => u.team_id === t.id && u.week <= Math.max(1, W)).sort((a, b) => b.week - a.week)[0];
  const flags = [];
  if (W > 0 && !entry?.submitted_at) flags.push(['bad', entry ? 'Entry not submitted' : 'No PULL entry']);
  if (W > 0 && !tW) flags.push(['bad', 'Test not set up']);
  if (W > 0 && n < N()) flags.push(['warn', `${n} of ${N()} interviews`]);
  if (still >= 3) flags.push(['warn', `No hypothesis change in ${still} weeks`]);
  if (entry?.short_reason) flags.push(['', 'Gave a reason for being short']);
  return { t, entry, tW, n, tests, ivs, ue, flags, members: A.members.filter(m => m.team_id === t.id) };
}
V.dashboard = () => {
  if (!S.all) return '<p class="lock">Loading…</p>';
  const cw = curWeek(), W = S.dashWeek ?? cw;
  const rows = S.teams.map(t => teamStatus(t, W)).sort((a, b) => b.flags.filter(f => f[0]).length - a.flags.filter(f => f[0]).length || (b.flags.some(x => x[0] === 'bad') - a.flags.some(x => x[0] === 'bad')) || a.t.name.localeCompare(b.t.name));
  const need = rows.filter(r => r.flags.some(f => f[0])).length;
  const wsel = `<select data-act="dashweek" style="width:auto">${Array.from({ length: S.cohort.weeks + 1 }, (_, w) => `<option value="${w}" ${w === W ? 'selected' : ''}>${w ? 'Week ' + w : 'Before Week 1'}${w === cw ? ' (now)' : ''}</option>`).join('')}</select>`;
  if (!S.teams.length) return `<h1>All teams</h1><div class="box">No teams yet. Add students on <a href="#students">Students & settings</a>; teams are created from the roster.</div>`.replace('#students', '#people');
  return `<div class="row spread"><h1>All teams · ${W ? 'Week ' + W : 'before Week 1'}</h1>${wsel}</div><p class="sub">${W ? `Entries due Wednesday ${dueWed(W)}, before Thursday coaching. ` : ''}<b>${need} of ${S.teams.length} teams need attention.</b></p>
 <table class="stack"><thead><tr><th>Team</th><th>Needs attention</th><th>Interviews</th><th>Week ${W} test</th><th>Earlier tests</th><th class="n">LTV : CAC</th></tr></thead><tbody>${rows.map(r => { const u = ueCalc(r.ue?.data); return `<tr class="click" data-act="goteam" data-id="${r.t.id}" tabindex="0"><td><b>${esc(r.t.name)}</b><div class="lock">${r.members.length} student${r.members.length === 1 ? '' : 's'} · ${r.entry?.submitted_at ? 'Entry submitted' : r.entry ? 'Entry in draft' : 'No entry yet'}</div></td><td><div class="why">${r.flags.length ? r.flags.map(([c, x]) => `<span class="tag ${c}">${x}</span>`).join('') : '<span class="tag ok">On track</span>'}</div>${r.entry?.short_reason ? `<div class="lock" style="margin-top:4px">“${esc(r.entry.short_reason)}”</div>` : ''}</td><td class="n">${r.n} / ${N()}</td><td>${W ? res(r.tW, r.ivs) : '—'}</td><td style="white-space:nowrap">${Array.from({ length: Math.max(0, W - 1) }, (_, i) => { const e = testOf(i + 1, r.tests); return !e || !e.closed_at ? '<span class="tag">—</span>' : passed(e, r.ivs) ? '<span class="tag ok">Pass</span>' : '<span class="tag bad">Fail</span>'; }).join(' ') || '<span class="lock">None yet</span>'}</td><td class="n">${ueStarted(r.ue?.data) ? `<b>${u.ratio.toFixed(1)}×</b><div class="lock">${measured(r.ue.data)} of 6 measured</div>` : '<span class="lock">Not started</span>'}</td></tr>`; }).join('')}</tbody></table>
 <p class="lock" style="margin-top:10px">Click a team to open its pages. Instructor views of team pages are read only, except the Team page.</p>`;
};

// ----- Instructor: students and settings -----
async function admin(body) {
  const { data, error } = await sb.functions.invoke('admin', { body });
  if (error) { let msg = error.message; try { msg = (await error.context.json()).error || msg; } catch { } toast(msg); return null; }
  return data;
}
V.people = () => {
  if (!S.all) return '<p class="lock">Loading…</p>';
  const c = S.cohort, byTeam = S.teams.map(t => [t, S.all.members.filter(m => m.team_id === t.id)]);
  const ins = S.all.members.filter(m => m.role === 'instructor');
  return `<h1>Students & settings</h1><p class="sub">Add students, reset passwords and set the course calendar. Only instructors see this page.</p>
 <div class="box"><h3>Course</h3><div class="grid"><div><label for="cn">Course name</label><input id="cn" value="${esc(c.name)}"></div><div><label for="cs">Week 1 starts (a Thursday)</label><input id="cs" type="date" value="${esc(c.start_date)}"></div><div><label for="cw">Weeks</label><input id="cw" type="number" min="1" max="20" value="${c.weeks}"></div><div><label for="ci">Interviews required each week</label><input id="ci" type="number" min="0" value="${c.interviews_per_week}"></div></div>
 <div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn pri" data-act="savecohort">Save course settings</button></div></div>
 <h2>Add students</h2><div class="box"><p class="hint">One student per line: <b>email, name, team</b>. A team is created the first time its name appears. Each student gets a temporary password, shown once below for you to send them. They choose their own at first sign-in.</p>
 <textarea id="roster" rows="6" placeholder="jane.doe@duke.edu, Jane Doe, Team Ledger&#10;sam.lee@duke.edu, Sam Lee, Team Ledger"></textarea>
 <div class="row" style="margin-top:12px"><button class="btn pri" data-act="addroster">Add students</button></div>
 ${S.added ? `<div class="box" style="margin-top:16px"><div class="row spread"><h3 style="margin:0">Temporary passwords</h3><button class="btn" data-act="copypw">Copy all</button></div><p class="hint">Shown only now. Send each student their email and password, plus the link to this site.</p><table><thead><tr><th>Email</th><th>Team</th><th>Temporary password or problem</th></tr></thead><tbody>${S.added.map(a => `<tr><td>${esc(a.email)}</td><td>${esc(a.team || '')}</td><td>${a.password ? `<code class="pw">${esc(a.password)}</code>` : `<span class="tag bad">${esc(a.error)}</span>`}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>
 <h2>Roster</h2>
 ${byTeam.length ? byTeam.map(([t, ms]) => `<details ${ms.length ? '' : 'open'}><summary><b>${esc(t.name)}</b><span class="lock">${ms.length} student${ms.length === 1 ? '' : 's'}</span></summary><div>${ms.length ? `<table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Status</th><th></th></tr></thead><tbody>${ms.map(m => `<tr><td>${esc(m.name || '—')}</td><td>${esc(m.email)}</td><td>${m.must_change_password ? '<span class="tag warn">Temporary password</span>' : '<span class="tag ok">Signed in</span>'}</td><td><div class="row" style="justify-content:flex-end"><select data-act="move" data-id="${m.user_id}" style="width:auto" aria-label="Move ${esc(m.email)} to team"><option value="">Move to…</option>${S.teams.filter(x => x.id !== t.id).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><button class="btn" data-act="resetpw" data-id="${m.user_id}" data-email="${esc(m.email)}">Reset password</button><button class="btn danger" data-act="rmstudent" data-id="${m.user_id}" data-email="${esc(m.email)}">Remove</button></div></td></tr>`).join('')}</tbody></table>` : `<p class="lock">No students. <button class="btn danger" data-act="rmteam" data-id="${t.id}" data-name="${esc(t.name)}">Delete empty team</button></p>`}</div></details>`).join('') : '<p class="lock">No students yet.</p>'}
 <h2>Instructors</h2><table><tbody>${ins.map(m => `<tr><td>${esc(m.name || m.email)}</td><td>${esc(m.email)}</td></tr>`).join('')}</tbody></table>`;
};

// ---------- events ----------
const A = {
  async signout(el, ev) { ev.preventDefault(); await sb.auth.signOut(); location.hash = ''; boot(); },
  chpw(el, ev) { ev.preventDefault(); pwScreen(false); },
  cancelpw(el, ev) { ev.preventDefault(); render(); },
  tab(el) { S.tab = el.dataset.v; render(); },
  revert(el) { const k = el.dataset.k, prev = latestBefore(S.draft.week); S.draft[k] = prev?.[k] || ''; savePullSoon(); render(); },
  ev(el) { const c = el.dataset.code, d = S.draft; d.evidence = d.evidence.includes(c) ? d.evidence.filter(x => x !== c) : [...d.evidence, c]; savePullSoon(); render(); },
  async submitpull() {
    await savePull(); const d = S.draft;
    const { data, error } = await sb.from('pull_entries').update({ submitted_at: new Date().toISOString() }).eq('id', d.id).select().single();
    if (fail(error, 'Could not submit')) return;
    d.submitted_at = data.submitted_at; toast(`${wkName(d.week)} submitted`); await render(true);
  },
  newiv() { S.ivSel = 'new'; render(); scrollTo(0, 0); },
  openiv(el) { S.ivSel = el.dataset.id; render(); scrollTo(0, 0); },
  back() { S.ivSel = null; S.exSel = null; S.newEx = null; render(); },
  saveiv: saveIv,
  async deliv() { if (!confirm('Delete this interview? This can\'t be undone.')) return; const { error } = await sb.from('interviews').delete().eq('id', S.ivSel); if (!fail(error, 'Could not delete')) { S.ivSel = null; toast('Deleted'); await render(true); } },
  newex() { S.newEx = null; S.exSel = 'new'; render(); scrollTo(0, 0); },
  openex(el, ev) { ev.preventDefault(); S.exSel = el.dataset.id; S.ivSel = null; if (location.hash !== '#experiments') location.hash = 'experiments'; else render(); scrollTo(0, 0); },
  saveex: saveEx, draftex: draftEx, closeex: closeEx,
  async delex() { if (!confirm('Delete this test so you can set it up again?')) return; const { error } = await sb.from('tests').delete().eq('id', S.exSel); if (!fail(error, 'Could not delete')) { S.exSel = null; await render(true); } },
  saveteam: saveTeam, saveme: saveMe,
  async goteam(el) { S.teamId = el.dataset.id; sessionStorage.setItem('nv-team', S.teamId); S.ivSel = S.exSel = null; await loadTeam(); location.hash = 'home'; },
  async savecohort() {
    const g = id => document.getElementById(id).value;
    const row = { name: g('cn').trim(), start_date: g('cs'), weeks: +g('cw'), interviews_per_week: +g('ci') };
    if (new Date(row.start_date + 'T12:00').getDay() !== 4 && !confirm('That date is not a Thursday. Weeks are meant to run Thursday to Wednesday. Save anyway?')) return;
    const { data, error } = await sb.from('cohorts').update(row).eq('id', S.cohort.id).select().single();
    if (!fail(error, 'Could not save')) { S.cohort = data; toast('Course settings saved'); render(); }
  },
  async addroster(el) {
    const rows = document.getElementById('roster').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [email, name, ...t] = l.split(/\s*[,\t]\s*/); return { email: (email || '').toLowerCase(), name: name || '', team: t.join(', ').trim() }; });
    const bad = rows.filter(r => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email) || !r.team);
    if (!rows.length) return toast('Paste at least one line.');
    if (bad.length) return toast(`Check these lines (need email, name, team): ${bad.map(b => b.email || '?').join(', ')}`);
    el.disabled = true; el.textContent = 'Adding…';
    const out = await admin({ action: 'add', rows });
    if (out) { S.added = out.results; const { data } = await sb.from('teams').select('*').order('name'); S.teams = data || []; await render(true); }
    else { el.disabled = false; el.textContent = 'Add students'; }
  },
  copypw() { navigator.clipboard.writeText(S.added.filter(a => a.password).map(a => `${a.email}\t${a.password}`).join('\n')).then(() => toast('Copied')); },
  async resetpw(el) {
    if (!confirm(`Give ${el.dataset.email} a new temporary password? Their current password stops working.`)) return;
    const out = await admin({ action: 'reset', user_id: el.dataset.id });
    if (out) { S.added = [{ email: el.dataset.email, password: out.password }]; await render(true); document.getElementById('roster')?.scrollIntoView(); }
  },
  async rmstudent(el) {
    if (!confirm(`Remove ${el.dataset.email} from the class? Their login is deleted. Their team's work stays.`)) return;
    if (await admin({ action: 'remove', user_id: el.dataset.id })) { toast('Removed'); await render(true); }
  },
  async rmteam(el) {
    if (!confirm(`Delete ${el.dataset.name} and everything it logged?`)) return;
    if (await admin({ action: 'remove_team', team_id: el.dataset.id })) { const { data } = await sb.from('teams').select('*').order('name'); S.teams = data || []; toast('Team deleted'); await render(true); }
  },
};
R.addEventListener('click', ev => { const t = ev.target.closest('[data-act]'); if (!t || t.tagName === 'SELECT' || t.disabled) return; const f = A[t.dataset.act]; if (f) f(t, ev); });
R.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('tr.click')) ev.target.click(); });
R.addEventListener('change', async ev => {
  const t = ev.target, act = t.dataset.act;
  if (act === 'pickteam') { S.teamId = t.value || null; t.value ? sessionStorage.setItem('nv-team', t.value) : sessionStorage.removeItem('nv-team'); S.ivSel = S.exSel = null; if (S.teamId) { await loadTeam(); location.hash = 'home'; render(); } else { location.hash = 'dashboard'; render(true); } }
  else if (act === 'dashweek') { S.dashWeek = +t.value; render(); }
  else if (act === 'xmethod' && S.newEx) { const g = id => document.getElementById(id)?.value ?? ''; Object.assign(S.newEx, { name: g('xName'), element: g('xEl'), prediction: g('xPred'), design: g('xd'), action: g('xAct'), n: g('xN'), pass: g('xPass'), method: t.value }); render(); }
  else if (act === 'move' && t.value) { const out = await admin({ action: 'move', user_id: t.dataset.id, team_id: t.value }); if (out) { toast('Moved'); render(true); } else t.value = ''; }
});
R.addEventListener('input', ev => {
  const t = ev.target;
  if (t.dataset.pf) {
    const k = t.dataset.pf; S.draft[k] = t.value; savePullSoon();
    if (K.includes(k)) { const prev = latestBefore(S.draft.week); document.getElementById('ind_' + k).innerHTML = ind(S.draft, prev, k); document.getElementById('psent').innerHTML = pullSent(S.draft); const f = K.every(x => (S.draft[x] || '').trim()); document.getElementById('chkfill').innerHTML = f ? '<span class="tag ok">Done</span>' : '<span class="tag bad">Not yet</span>'; }
    const st = document.getElementById('savest'); if (st) { st.textContent = 'Editing…'; st.className = 'saved busy'; }
    return;
  }
  const uk = t.dataset.ue, um = t.dataset.uem, us = t.dataset.ues;
  if (uk || um || us) {
    const d = S.ueDraft.data;
    if (uk) d[uk].v = t.value === '' ? '' : +t.value;
    if (um) d[um].m = t.value === 'm';
    if (us) d[us].src = t.value;
    ueRefresh(); saveUESoon(); return;
  }
  if (t.id === 'xr' || t.id === 'xg') calc();
});
R.addEventListener('submit', async ev => {
  ev.preventDefault(); const f = ev.target.dataset.form;
  if (f === 'login') {
    const btn = ev.target.querySelector('button'); btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: document.getElementById('em').value.trim(), password: document.getElementById('pw').value });
    if (error) return loginScreen(error.message === 'Invalid login credentials' ? 'That email and password don\'t match.' : error.message);
    boot();
  }
  if (f === 'pw') {
    const a = document.getElementById('np1').value, b = document.getElementById('np2').value, e = document.getElementById('pwerr');
    if (a !== b) { e.innerHTML = '<div class="err">The two passwords don\'t match.</div>'; return; }
    if (a.length < 10) { e.innerHTML = '<div class="err">Use at least 10 characters.</div>'; return; }
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) { e.innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    await sb.from('members').update({ must_change_password: false }).eq('user_id', S.user.id);
    S.me.must_change_password = false; toast('Password saved'); render(true);
  }
});
addEventListener('hashchange', () => { if (!S.me) return; S.ivSel = null; if (location.hash !== '#experiments') S.exSel = null; render(isIns() && ['dashboard', 'people'].includes(view())); });
addEventListener('beforeunload', ev => { const st = document.getElementById('savest') || document.getElementById('uest'); if (st?.classList.contains('busy')) { ev.preventDefault(); } });

async function boot() {
  Object.assign(S, { user: null, me: null, all: null, draft: null, ueDraft: null, added: null, ivSel: null, exSel: null });
  const ok = await loadMe();
  if (!S.user) return loginScreen();
  if (!ok || !S.me) return noAccess();
  if (S.me.must_change_password) return pwScreen(true);
  await render(true);
}
boot();
