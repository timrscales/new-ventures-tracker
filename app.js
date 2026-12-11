// New Ventures Tracker. Static page; all data and access rules live in Supabase.
// The publishable key below is meant to be public: what each person can read or write
// is enforced by the database's row-level security, not by this code.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';

const SB_URL = 'https://xdnoztvepsgffykiqfgv.supabase.co';
const SB_KEY = 'sb_publishable_hKEJ2uA9q2so9p0WlnPgBw_LuADsEwX';
const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

// ---------- small helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const M = $('main');
let toastT;
function toast(msg, bad) { const t = $('toast'); t.textContent = msg; t.className = 'toast on' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = 'toast', bad ? 6000 : 2500); }
const fail = (e, what) => { console.error(e); toast(`${what || 'Couldn’t save'}: ${e?.message || e}`, true); };
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ---------- PULL vocabulary ----------
const F = ['Target customer', 'Project', 'Unavoidable', 'Looking', 'Lacking'];
const K = ['who', 'project', 'unavoidable', 'looking', 'lacking'];
const L = ['We believe that…', 'need to…', 'because…', 'Their current options are…', 'but those options are lacking because…'];
const H = ['Who exactly? Narrow enough that you could name 20 real people. Describe their situation or trigger, not just demographics.', 'The project already on their to-do list, in their words, not your product. It should finish the phrase "need to…"', 'Why they can\'t skip it or put it off: a deadline, a requirement, or a real cost of doing nothing.', 'How they are already trying to solve it today: tools, people, workarounds, money or time spent.', 'Why those options fall short for them: too slow, too costly, too hard, or missing something they need.'];
const SCN = ['Project', 'Unavoidable', 'Looking', 'Lacking'], SCW = { c: 'confirmed', x: 'contradicted', n: "didn't come up", '': 'not scored yet' };
const UE = [['price', 'Price per sale', '$', 'What one customer pays you for one purchase. Use the price you are testing, not a hope.'],
  ['ctd', 'Cost to deliver one sale', '$', 'Everything it takes to deliver once: team hours at a real wage, software, fees, AI calls.'],
  ['freq', 'Purchases per customer per year', '#', 'How often the same customer buys again in a year.'],
  ['life', 'Years a customer stays', '#', 'Be conservative. Under a year is fine: write 0.5.'],
  ['reach', 'Cost to reach one prospect', '$', 'Ads, events, time spent on outreach, divided by people reached.'],
  ['conv', 'Share of prospects who buy', '%', 'From a test, ideally a pay test. Interviews saying yes don\'t count.']];
const KINDS = ['Landing page', 'Pre-sale', 'Pilot offer', 'Concierge run', 'Fake door', 'Other'];

// ---------- state ----------
const S = { me: null, cohort: null, teams: [], members: [], pull: [], ivs: [], tests: [], ue: [], viewTeam: null };
let ivSel = null, exSel = null, tab = 'journal', rosterOut = null;
const isIns = () => S.me?.role === 'instructor';
const T = () => isIns() ? S.viewTeam : S.me.team_id;
const team = () => S.teams.find(t => t.id === T());
const mine = arr => arr.filter(r => r.team_id === T());
const teamPull = () => mine(S.pull).sort((a, b) => a.week - b.week);
const teamIvs = () => mine(S.ivs).sort((a, b) => b.code.localeCompare(a.code, undefined, { numeric: true }));
const teamTests = () => mine(S.tests).sort((a, b) => a.week - b.week);
const teamUe = () => mine(S.ue).sort((a, b) => a.week - b.week);
const target = () => S.cohort.interviews_per_week;

// ---------- calendar: weeks run Thursday to Wednesday, entries lock end of the following Thursday ----------
const startD = () => new Date(S.cohort.start_date + 'T00:00:00');
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtD = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const curWeek = () => { const n = Math.floor((Date.now() - startD()) / (7 * 864e5)) + 1; return Math.max(0, Math.min(S.cohort.weeks, n)); };
const weekStart = w => addD(startD(), (w - 1) * 7);
const weekDue = w => addD(startD(), w * 7 - 1);
const lockAt = w => { const d = addD(startD(), w * 7); d.setHours(23, 59, 0, 0); return d; };
const lockedFor = w => !isIns() && Date.now() > lockAt(w);
const launched = w => Date.now() >= weekStart(w);

// ---------- domain rules (same as the prototype) ----------
const complete = v => !!v.target_match && v.scores.every(x => x) && v.scores.every((x, j) => x === 'n' || String(v.quotes[j] || '').trim());
const counts = v => v.target_match === 'Yes' && complete(v);
const whyNot = v => !v.target_match ? 'Target match not answered' : v.target_match !== 'Yes' ? 'Not the target customer' : v.scores.some(x => !x) ? 'Scorecard not finished' : 'Quote missing';
const wkIv = w => teamIvs().filter(i => i.week === w && counts(i));
const testOf = w => teamTests().find(e => e.week === w);
const tally = e => { const r = S.ivs.filter(i => i.team_id === e.team_id).filter(i => i.week === e.week && i.target_match === 'Yes'); return { reached: r.length, got: r.filter(i => i.criterion === 1).length }; };
const outcome = e => e.method === 'iv' ? tally(e) : { reached: e.reached, got: e.got };
const res = e => { if (!e) return '<span class="tag">No test</span>'; if (!launched(e.week)) return '<span class="tag">Launches Thu</span>'; if (!e.closed_at) return '<span class="tag warn">Running</span>'; const o = outcome(e); return o.got >= e.pass ? `<span class="tag ok">Pass · ${o.got} of ${o.reached}</span>` : `<span class="tag bad">Fail · ${o.got} of ${o.reached}</span>`; };
const lc = s => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
const pullSent = v => { const f = k => `<b>${esc(lc(String(v?.[k] || '…').trim().replace(/\.$/, '') || '…'))}</b>`; return `<p class="pullsent">We believe that ${f('who')} need to ${f('project')} because ${f('unavoidable')}. Their current options are ${f('looking')} but those options are lacking because ${f('lacking')}.</p>`; };
const pullDl = v => `<dl class="pull">${K.map((k, i) => `<dt>${F[i]}</dt><dd>${esc(v[k])}</dd>`).join('')}</dl>`;
const scTag = s => ({ c: '<span class="tag ok">Confirmed</span>', x: '<span class="tag bad">Contradicted</span>', n: '<span class="tag">Didn\'t come up</span>' }[s] || '');
const dots = sc => sc.map((x, j) => `<span class="dot ${x === 'c' ? '' : x === 'x' ? 'bad' : 'idle'}" title="${SCN[j]}: ${SCW[x]}" aria-label="${SCN[j]}: ${SCW[x]}" role="img"></span>`).join('');
const usd = x => '$' + Math.round(x).toLocaleString('en-US');
const fmtU = (u, v) => v === '' || v == null ? '—' : u === '$' ? usd(v) : u === '%' ? v + '%' : String(v);

// Unit economics: data = { price: { v, m, src }, ... }
const blankUe = () => Object.fromEntries(UE.map(([k]) => [k, { v: '', m: false, src: '' }]));
const ueAt = w => { const s = teamUe().filter(u => u.week <= w).pop(); return s ? { ...blankUe(), ...structuredClone(s.data) } : blankUe(); };
function ueCalc(d, gen) {
  let [p, c, f, l, r, cv] = ['price', 'ctd', 'freq', 'life', 'reach', 'conv'].map(k => +d[k]?.v || 0);
  if (gen) { p *= 1.25; c *= .75; l *= 1.5; r *= .5; }
  const contrib = p - c, cac = cv > 0 ? r / (cv / 100) : 0, ltv = contrib * f * l, ratio = cac > 0 ? ltv / cac : 0, payback = contrib > 0 && f > 0 ? cac / (contrib * f / 12) : 0;
  return { contrib, cac, ltv, ratio, payback, margin: p ? contrib / p : 0 };
}
const measuredN = d => UE.filter(([k]) => d[k]?.m).length;

// ---------- data ----------
const IVCOLS = 'id,team_id,code,week,held_on,interviewee,location,conducted_by,target_match,scores,quotes,criterion,criterion_quote,surprises,created_at';
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
async function loadAll() {
  const [teams, members, pull, ivs, tests, ue] = await Promise.all([
    q(sb.from('teams').select('*').order('name')),
    q(sb.from('members').select('*').order('name')),
    q(sb.from('pull_entries').select('*')),
    q(sb.from('interviews').select(IVCOLS)),
    q(sb.from('tests').select('*')),
    q(sb.from('unit_econ').select('*')),
  ]);
  Object.assign(S, { teams, members, pull, ivs, tests, ue });
}
async function reload(tbl) {
  const map = { pull_entries: 'pull', interviews: 'ivs', tests: 'tests', unit_econ: 'ue', teams: 'teams', members: 'members' };
  S[map[tbl]] = await q(sb.from(tbl).select(tbl === 'interviews' ? IVCOLS : '*'));
}

// ---------- gate screens ----------
function gate(html) { $('app').hidden = true; const g = $('gate'); g.hidden = false; g.innerHTML = html; }
function loginScreen(msg) {
  gate(`<form class="box" id="loginF"><div class="brand" style="padding:0;margin-bottom:12px"><span class="mark" aria-hidden="true">NV</span><div><b>New Ventures</b><small>Course tracker</small></div></div>
  <h1 style="font-size:22px">Sign in</h1><p class="sub" style="margin-bottom:0">Use the email and temporary password your instructor sent you.</p>
  <label for="le">Email</label><input id="le" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required>
  <label for="lp">Password</label><input id="lp" type="password" autocomplete="current-password" required>
  ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
  <button class="btn pri" style="width:100%;justify-content:center;margin-top:18px">Sign in</button>
  <p class="lock" style="margin-bottom:0">Forgot your password? Ask your instructor to reset it.</p></form>`);
  $('loginF').onsubmit = async ev => {
    ev.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: (v => v.includes('@') ? v : v + '@example.com')($('le').value.trim().toLowerCase()), password: $('lp').value });
    if (error) return loginScreen(error.message === 'Invalid login credentials' ? 'That email and password don’t match.' : error.message);
    start();
  };
}
function changePwScreen() {
  gate(`<form class="box" id="pwF"><h1 style="font-size:22px">Choose your password</h1><p class="sub">You signed in with a temporary password. Pick your own to continue.</p>
  <label for="p1">New password</label><input id="p1" type="password" minlength="10" autocomplete="new-password" required><p class="hint" style="margin-top:4px">At least 10 characters.</p>
  <label for="p2">Repeat it</label><input id="p2" type="password" minlength="10" autocomplete="new-password" required>
  <div id="pwE"></div><button class="btn pri" style="width:100%;justify-content:center;margin-top:18px">Save and continue</button></form>`);
  $('pwF').onsubmit = async ev => {
    ev.preventDefault();
    if ($('p1').value !== $('p2').value) { $('pwE').innerHTML = '<div class="err">The two passwords don’t match.</div>'; return; }
    const { error } = await sb.auth.updateUser({ password: $('p1').value });
    if (error) { $('pwE').innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    await sb.from('members').update({ must_change_password: false }).eq('user_id', S.me.user_id);
    S.me.must_change_password = false; start();
  };
}

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return loginScreen();
  try {
    S.me = await q(sb.from('members').select('*').eq('user_id', session.user.id).maybeSingle());
    if (!S.me) { await sb.auth.signOut(); return loginScreen('This account isn’t on a course roster. Ask your instructor.'); }
    if (S.me.must_change_password) return changePwScreen();
    S.cohort = await q(sb.from('cohorts').select('*').single());
    await loadAll();
  } catch (e) { return gate(`<div class="box"><h1 style="font-size:22px">Couldn’t load the course</h1><p class="err">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Try again</button></div>`); }
  $('gate').hidden = true; $('app').hidden = false;
  $('meName').textContent = S.me.name || S.me.email;
  render();
}
$('signout').onclick = async () => { await sb.auth.signOut(); S.me = null; location.hash = ''; loginScreen(); };

// ---------- navigation ----------
const stuNav = [['home', 'Home'], ['team', 'Team'], ['pull', 'PULL journal'], ['interviews', 'Interviews'], ['experiments', 'Weekly tests'], ['math', 'Unit economics']];
const insNav = [['dashboard', 'All teams'], ['roster', 'Roster'], ['settings', 'Course settings']];
function pages() { return isIns() ? (S.viewTeam ? [...insNav, ...stuNav] : insNav) : stuNav; }
function view() { const h = location.hash.slice(1), n = pages().map(x => x[0]); return n.includes(h) ? h : n[0]; }
function nav() {
  const cur = view(), w = curWeek();
  $('who').textContent = isIns() ? 'Instructor' : (team()?.name || '');
  $('wk').innerHTML = w === 0
    ? `<small><span>Starts ${fmtD(startD())}</span><span>${S.cohort.weeks} weeks</span></small>`
    : `<small><span>Week ${w} of ${S.cohort.weeks}</span><span>${fmtD(weekStart(w))} – ${fmtD(weekDue(w))}</span></small><div class="steps" aria-hidden="true">${Array.from({ length: S.cohort.weeks }, (_, i) => `<i class="${i + 1 < w ? 'done' : i + 1 === w ? 'now' : ''}"></i>`).join('')}</div>`;
  const link = ([h, t]) => `<a href="#${h}" class="${cur === h ? 'on' : ''}">${t}</a>`;
  $('nav').innerHTML = isIns()
    ? insNav.map(link).join('') + (S.viewTeam ? `<div class="navsect">${esc(team()?.name)}</div>` + stuNav.map(link).join('') : '')
    : stuNav.map(link).join('');
}
function render() {
  nav(); const v = view(); if (v !== 'math') ueCur = null;
  M.innerHTML = (isIns() && stuNav.some(x => x[0] === v) ? `<div class="banner"><span>Viewing <b>${esc(team()?.name)}</b> as instructor. Read-only.</span><a href="#dashboard">← All teams</a></div>` : '') + V[v]();
  if (isIns() && stuNav.some(x => x[0] === v)) { M.querySelectorAll('input,textarea,select,[data-ev]').forEach(el => el.disabled = true); M.querySelectorAll('[data-saveiv],[data-deliv],[data-saveex],[data-closeex],[data-submit],[data-revert],[data-new],[data-saveteam]').forEach(el => el.hidden = true); }
  after[v]?.(); window.scrollTo(0, 0);
}
addEventListener('hashchange', () => { ivSel = null; exSel = null; if (S.me) render(); });

// ---------- autosave status ----------
let saveState = 'idle';
const savedLbl = () => saveState === 'busy' ? '<span class="saved busy">Saving…</span>' : saveState === 'err' ? '<span class="saved err">Not saved</span>' : saveState === 'ok' ? '<span class="saved">Saved</span>' : '';
function setSave(s) { saveState = s; const el = $('svst'); if (el) el.innerHTML = savedLbl(); }

// ---------- PULL entry editing ----------
const pullWeek = () => curWeek();
function curEntry() {
  const w = pullWeek(), all = teamPull(), ex = all.find(p => p.week === w);
  const prev = all.filter(p => p.week < w).pop() || null;
  if (ex) return { cur: ex, prev, draft: false };
  const base = { team_id: T(), week: w, learned: '', evidence: [], plan: '', decisions: '', short_reason: '', submitted_at: null };
  K.forEach(k => base[k] = prev ? prev[k] : '');
  return { cur: base, prev, draft: true };
}
const savePull = debounce(async () => {
  const { cur } = curEntry(); setSave('busy');
  const row = { team_id: T(), week: pullWeek(), evidence: cur.evidence, learned: cur.learned, plan: cur.plan, decisions: cur.decisions, short_reason: cur.short_reason };
  K.forEach(k => row[k] = cur[k]);
  try {
    const d = await q(sb.from('pull_entries').upsert(row, { onConflict: 'team_id,week' }).select().single());
    S.pull = S.pull.filter(p => !(p.team_id === d.team_id && p.week === d.week)).concat(d); setSave('ok');
  } catch (e) { setSave('err'); fail(e); }
}, 700);
function editPull(k, v) {
  const e = curEntry();
  if (e.draft) { S.pull.push(e.cur); }
  const c = curEntry().cur; c[k] = v; savePull();
}

// ---------- views ----------
const V = {
home() {
  const w = curWeek(), t = team(), mem = S.members.filter(m => m.team_id === T()), ivw = wkIv(w), tw = testOf(w), tn = testOf(w + 1), u = ueCalc(ueAt(Math.max(w, 1))), mN = measuredN(ueAt(Math.max(w, 1))), { cur } = curEntry(), n = target();
  const testLine = !tw ? '<span class="tag bad">Not set up</span>' : res(tw);
  return `<h1>${esc(t.name)}</h1><p class="sub">${esc(t.venture || 'Add a one-line description on the Team page')} · ${mem.map(m => esc(m.name || m.email)).join(', ')}</p>
  ${w === 0 ? `<div class="banner"><span>The course starts ${fmtD(startD())}. Use this time to write your starting hypothesis in the PULL journal.</span></div>` : ''}
  <div class="grid3">
   <a class="box card" href="#interviews"><div class="k">Interviews this week</div><div class="result">${ivw.length} <span class="of">of ${n}</span></div><div class="meter"><i style="width:${Math.min(100, ivw.length / Math.max(n, 1) * 100)}%"></i></div><div class="lock">${Math.max(0, n - ivw.length)} to go${w ? ` by Wed ${fmtD(weekDue(w))}` : ''}</div></a>
   <a class="box card" href="#experiments"><div class="k">This week’s test</div><div style="font-weight:600;font-size:17px;line-height:1.35;margin:4px 0 10px">${tw ? esc(tw.name) : 'No test set up for this week'}</div>${testLine}</a>
   <a class="box card" href="#math"><div class="k">LTV : CAC</div><div class="result">${u.ratio.toFixed(1)}×</div><div style="margin-top:8px">${u.ratio >= 3 ? '<span class="tag ok">3× or more</span>' : '<span class="tag warn">Below 3×</span>'} <span class="lock">${mN} of 6 measured</span></div></a>
  </div>
  <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));margin-bottom:16px">
   <div class="box"><h3>This week, in order</h3><ul class="due">
    <li><div><a href="#interviews">1. ${n} target-customer interviews</a><span class="when">Through Wed</span></div><span class="tag ${ivw.length >= n ? 'ok' : 'warn'}">${ivw.length} of ${n}</span></li>
    <li><div><a href="#experiments">2. Run the Week ${w} test</a><span class="when">Launched Thu, must end by Wed</span></div>${testLine}</li>
    <li><div><a href="#experiments">3. Close out the Week ${w} test</a><span class="when">Before writing the entry</span></div>${tw?.closed_at ? '<span class="tag ok">Done</span>' : '<span class="tag">Not yet</span>'}</li>
    <li><div><a href="#pull">4. Submit the Week ${w} PULL entry</a><span class="when">Wed${w ? ' ' + fmtD(weekDue(w)) : ''}, 11:59pm</span></div>${cur.submitted_at ? '<span class="tag ok">Submitted</span>' : '<span class="tag warn">Draft</span>'}</li>
    <li><div><span style="font-weight:500">5. Coaching session</span><span class="when">Thu, in class</span></div><span class="tag">Scheduled</span></li>
    ${w < S.cohort.weeks ? `<li><div><a href="#experiments">6. Set up the Week ${w + 1} test</a><span class="when">Thu, right after coaching</span></div>${tn ? '<span class="tag ok">Set up</span>' : '<span class="tag">Next</span>'}</li>` : ''}</ul></div>
   <div class="box quote"><div class="row spread"><h3 style="margin:0">Current PULL hypothesis</h3><span class="lock">Week ${w} ${cur.submitted_at ? 'entry' : 'draft'}</span></div>${pullSent(cur)}<div style="margin-top:14px"><a href="#pull" class="btn">Open journal</a></div></div>
  </div>`;
},

pull() {
  const all = teamPull(), w = pullWeek();
  const t = `<div class="tabs" role="tablist"><button role="tab" aria-selected="${tab === 'journal'}" class="${tab === 'journal' ? 'on' : ''}" data-tab="journal">Journal</button><button role="tab" aria-selected="${tab === 'timeline'}" class="${tab === 'timeline' ? 'on' : ''}" data-tab="timeline">Timeline</button></div>`;
  const head = `<h1>PULL journal</h1><p class="sub">Each Wednesday entry reports what this week’s test and interviews showed, and sets the hypothesis for next week. Entries lock after Thursday coaching.</p>`;
  if (tab === 'timeline') {
    if (!all.length) return head + t + '<div class="box empty">No entries yet.</div>';
    return head + t + `<div class="scroll"><table><thead><tr><th>Field</th>${all.map(p => `<th>${p.week ? 'Week ' + p.week : 'Start'}${p.submitted_at ? '' : ' (draft)'}</th>`).join('')}</tr></thead><tbody>${K.map((k, i) => `<tr><th>${F[i]}</th>${all.map((p, j) => `<td class="${j && p[k] !== all[j - 1][k] ? 'chg' : ''}">${esc(p[k])}</td>`).join('')}</tr>`).join('')}<tr><th>That week’s test</th>${all.map(p => { const e = testOf(p.week); return `<td>${e ? `<div style="margin-bottom:4px">${esc(e.name)}</div>${res(e)}` : '<span class="lock">No test</span>'}</td>`; }).join('')}</tr></tbody></table></div><p class="lock">Highlighted cells changed from the prior week. Read across: did the hypothesis change after a fail, and hold after a pass?</p>`;
  }
  const { cur: c, prev } = curEntry(), n = wkIv(w).length, tw = testOf(w), closed = !tw || !!tw.closed_at, sub = !!c.submitted_at, lk = lockedFor(w), ro = lk;
  const ind = k => !prev ? '' : c[k] !== prev[k] ? `<span class="tag warn">Changed from ${prev.week ? 'Week ' + prev.week : 'start'}</span> <button class="back act" style="min-height:0;padding:0 0 0 6px;font-size:13px" data-revert="${k}">Revert</button>` : `<span class="lock">Same as ${prev.week ? 'Week ' + prev.week : 'start'}</span>`;
  const evChoices = teamIvs().filter(i => i.week === w || i.week === w - 1);
  const filled = K.every(k => String(c[k] || '').trim());
  const ueDone = teamUe().some(u => u.week === Math.max(w, 1));
  const label = w ? `Week ${w} entry` : 'Starting hypothesis';
  return head + t + `<div class="two"><div><div class="box"><div class="row spread"><h2 style="margin:0">${label}</h2><div class="row"><span id="svst">${savedLbl()}</span>${sub ? '<span class="tag ok">Submitted</span>' : lk ? '<span class="tag bad">Locked</span>' : w ? `<span class="tag warn">Due Wed ${fmtD(weekDue(w))}</span>` : ''}</div></div>
  ${prev ? `<div class="box" style="margin:14px 0 0"><b>Pre-filled from your ${prev.week ? 'Week ' + prev.week + ' entry' : 'starting hypothesis'}.</b> Change only what this week’s evidence changed. Edited fields are marked, and the timeline highlights them. If nothing changed, leave them as they are and explain why in “What we learned.”</div>` : ''}
  ${lk ? '<div class="err">This week is locked after Thursday coaching. Ask your instructor if something needs fixing.</div>' : ''}
  ${K.map((k, i) => `<div class="row spread" style="margin-top:18px"><label for="p${k}" style="margin:0">${F[i]}</label><span id="ind${k}">${ind(k)}</span></div><p class="hint" id="h${k}" style="margin-top:4px">${H[i]}</p><div class="lf"><span id="l${k}">${L[i]}</span><textarea id="p${k}" data-pk="${k}" rows="2" aria-describedby="l${k} h${k}" ${ro ? 'disabled' : ''}>${esc(c[k])}</textarea></div>`).join('')}
  ${w ? `<p class="sect">What changed</p>
  <label for="pw">What we learned this week, and why it changed</label><p class="hint" id="hpw">Start with the Week ${w} test result, then the interviews. Say what you dropped as well as what you added.</p><textarea id="pw" data-pf="learned" aria-describedby="hpw" placeholder="Close out the Week ${w} test first: its result goes here." ${ro ? 'disabled' : ''}>${esc(c.learned)}</textarea>
  <label>Evidence</label><p class="hint">Tap the interviews that drove a change.</p><div class="row">${evChoices.map(i => `<button class="tag ${c.evidence.includes(i.code) ? 'link' : 'off'} act" data-ev="${i.code}" aria-pressed="${c.evidence.includes(i.code)}" ${ro ? 'disabled' : ''}>${i.code}</button>`).join('') || '<span class="lock">No interviews logged for this week or last yet.</span>'}${tw ? `<a class="tag link" href="#experiments" data-e="${tw.id}">Week ${w} test · ${tw.closed_at ? (outcome(tw).got >= tw.pass ? 'Pass' : 'Fail') : 'Running'}</a>` : ''}</div>` : ''}
  <p class="sect">Next week</p>
  <label for="ppl">Plan for Week ${w + 1}</label><p class="hint" id="hppl">Who you’ll interview (${target()} minimum, whatever the test) and the test you’ll propose. Aim it at the weakest part of this hypothesis. You’ll refine it in Thursday coaching and launch it right after.</p><textarea id="ppl" data-pf="plan" aria-describedby="hppl" ${ro ? 'disabled' : ''}>${esc(c.plan)}</textarea>
  <label for="pd">Other decisions</label><p class="hint" id="hpd">Choices about the team, process or scope that aren’t part of the hypothesis itself.</p><textarea id="pd" data-pf="decisions" aria-describedby="hpd" placeholder="Team, process or scope decisions not about the hypothesis" ${ro ? 'disabled' : ''}>${esc(c.decisions)}</textarea>
  ${w && n < target() ? `<div class="box" style="margin:18px 0 0;background:var(--warnbg)"><b>${n} of ${target()} interviews logged.</b> You can submit short, but you must explain the gap. It shows on the instructor dashboard.<label for="psh">Why are you short this week?</label><textarea id="psh" data-pf="short_reason" rows="2" ${ro ? 'disabled' : ''}>${esc(c.short_reason)}</textarea></div>` : ''}
  </div></div>
  <aside class="sticky"><div class="box quote"><h3>Your hypothesis as a sentence</h3><div id="psent" aria-live="polite">${pullSent(c)}</div><p class="lock" style="margin-bottom:0">Updates as you type. If it doesn’t read cleanly, the hypothesis probably isn’t sharp yet.</p></div>
  <div class="box" id="subbox"><h3>Before you submit</h3><ul class="check">
   ${w ? `<li><span>Week ${w} test closed out<span class="lock" style="display:block">${tw ? 'Required to submit. Its result feeds this entry.' : 'No test was set up this week. Instructors will see that.'}</span></span>${tw ? (tw.closed_at ? '<span class="tag ok">Done</span>' : '<span class="tag bad">Not yet</span>') : '<span class="tag bad">No test</span>'}</li>` : ''}
   <li>All PULL fields filled ${filled ? '<span class="tag ok">Done</span>' : '<span class="tag bad">Not yet</span>'}</li>
   ${w ? `<li><span>${target()} target interviews<span class="lock" style="display:block">Short is allowed if you give a reason</span></span><span class="tag ${n >= target() ? 'ok' : 'warn'}">${n} of ${target()}</span></li>
   <li>Unit economics updated ${ueDone ? '<span class="tag ok">Done</span>' : '<span class="tag warn">Not this week</span>'}</li>` : ''}</ul>
   ${sub ? `<div style="margin-top:12px"><span class="tag ok">Submitted ${fmtD(new Date(c.submitted_at))}</span><p class="lock" style="margin:6px 0 0">You can still edit until Thursday coaching. Then it locks.</p></div>` : lk ? '' : (() => { const short = w && n < target() && !String(c.short_reason || '').trim(), ok = closed && filled && !short; return `<button class="btn pri" data-submit="1" ${ok ? '' : 'disabled'} style="width:100%;justify-content:center;margin-top:12px">Submit ${label.replace(' entry', '')}</button><p class="lock" style="margin:8px 0 0;text-align:center">${ok ? 'Ready. You can keep editing until Thursday coaching.' : !closed ? `Locked until the Week ${w} test is closed out.` : !filled ? 'Fill all five PULL fields first.' : 'Say why you’re short on interviews first.'}</p>`; })()}</div></aside></div>
  <h2>Earlier weeks</h2>${all.filter(p => p.week < w).reverse().map(p => `<details><summary><b>${p.week ? 'Week ' + p.week + ' entry' : 'Starting hypothesis'}</b><span class="row" style="gap:6px">${testOf(p.week) ? res(testOf(p.week)) : ''}<span class="tag">${p.submitted_at ? 'Submitted' : 'Not submitted'}</span></span></summary><div>${(e => e ? `<div class="box" style="margin:0 0 14px"><div class="row spread"><div><div class="k">Week ${e.week} test · ${e.method === 'iv' ? 'Interviews' : 'Practical'}</div><b>${esc(e.name)}</b></div>${res(e)}</div><p class="lock" style="margin:6px 0 0">Kill line: ${e.pass} of ${e.n} (${esc(lc(e.action))}). <a href="#experiments" data-e="${e.id}">Open test</a></p></div>` : '')(testOf(p.week))}${pullDl(p)}${p.learned ? `<p><b>What we learned:</b> ${esc(p.learned)}</p>` : ''}${p.evidence?.length ? `<p><b>Evidence:</b> ${p.evidence.map(esc).join(', ')}</p>` : ''}${p.plan ? `<p><b>Plan for next week:</b> ${esc(p.plan)}</p>` : ''}${p.decisions ? `<p><b>Decisions:</b> ${esc(p.decisions)}</p>` : ''}${p.short_reason ? `<p><b>Short on interviews because:</b> ${esc(p.short_reason)}</p>` : ''}</div></details>`).join('') || '<p class="lock">Earlier entries will appear here.</p>'}`;
},

interviews() {
  if (ivSel !== null) return ivDetail();
  const w = curWeek(), list = teamIvs();
  return `<div class="row spread"><div><h1>Interview log</h1><p class="sub">${list.length} logged · ${wkIv(w).length} of ${target()} counted this week</p></div><button class="btn pri" data-new="iv">+ Log interview</button></div>
  ${list.length ? `<table class="stack"><thead><tr><th>ID</th><th>Date</th><th>Interviewee</th><th>Conducted by</th><th>Week</th><th>Target match</th><th>Counts toward ${target()}</th><th>Test criterion</th><th>PULL scorecard</th></tr></thead><tbody>${list.map(v => `<tr class="click" data-i="${v.id}" tabindex="0"><td>${v.code}</td><td>${v.held_on ? fmtD(new Date(v.held_on + 'T00:00:00')) : '—'}</td><td>${esc(v.interviewee)}</td><td>${esc(v.conducted_by)}</td><td>${v.week}</td><td>${v.target_match || '—'}</td><td>${counts(v) ? '<span class="tag ok">Yes</span>' : `<span class="tag warn">No</span><div class="lock">${whyNot(v)}</div>`}</td><td>${v.criterion === 1 ? '<span class="tag ok">Meets it</span>' : v.criterion === 0 ? '<span class="tag">Doesn\'t</span>' : '<span class="lock">n/a</span>'}</td><td style="white-space:nowrap">${dots(v.scores)}</td></tr>`).join('')}</tbody></table>` : '<div class="box empty">No interviews yet. Log your first one.</div>'}
  <p class="lock" style="margin-top:10px">Scorecard dots, in order: Project, Unavoidable, Looking, Lacking. <span class="dot"></span>confirmed <span class="dot bad"></span>contradicted <span class="dot idle"></span>didn’t come up. Test criterion is n/a in practical-test weeks. An interview counts toward the weekly ${target()} when it’s with the target customer, all four scorecard elements are marked, and every confirmed or contradicted element has a quote.</p>`;
},

experiments() {
  if (exSel !== null) return exDetail();
  const w = curWeek(), list = teamTests(), next = !testOf(w) && w >= 1 && !lockedFor(w) ? w : (w + 1 <= S.cohort.weeks && !testOf(w + 1) ? w + 1 : null);
  return `<div class="row spread"><div><h1>Weekly tests</h1><p class="sub">One test every week. Launch it Thursday right after coaching; it must end and be closed out by Wednesday, before the PULL entry. Shorter tests are fine.</p></div><div style="text-align:right">${next ? `<button class="btn pri" data-new="ex" data-wk="${next}">+ Set up Week ${next} test</button><div class="lock" style="margin-top:4px">${next === w ? 'This week’s test is missing' : 'Launch Thu, after coaching'}</div>` : ''}</div></div>
  <div class="box quote"><b>How tests work.</b> Each week’s test can be discovery interviews or a practical test (landing page, pre-sale, pilot offer, concierge run). Practical tests give stronger evidence, so expect to move toward them in later weeks. Every week: at least ${target()} interviews with the target customer, whatever the test. Weeks run Thursday to Wednesday.</div>
  ${list.length ? `<table class="stack"><thead><tr><th>Week</th><th>Test</th><th>Method</th><th>Tests</th><th>Kill line</th><th>Result</th></tr></thead><tbody>${list.map(e => `<tr class="click" data-e="${e.id}" tabindex="0"><td>${e.week}</td><td>${esc(e.name)}</td><td>${e.method === 'iv' ? 'Interviews' : 'Practical'}</td><td>${esc(e.element)}</td><td>${e.pass} of ${e.n}</td><td>${res(e)}</td></tr>`).join('')}</tbody></table>` : '<div class="box empty">No tests yet.</div>'}`;
},

team() {
  const t = team(), mem = S.members.filter(m => m.team_id === T()), me = S.me;
  return `<h1>Team</h1><p class="sub">Who’s on the team, how to reach each other, and how you’ll work together. Visible to your team and instructors only.</p>
  <div class="box"><h3>Venture</h3><div class="grid"><div><label for="tn">Team name</label><input id="tn" value="${esc(t.name)}"></div><div><label for="tv">One-line description</label><input id="tv" value="${esc(t.venture)}"></div></div></div>
  <h2>Members</h2><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>What they bring</th></tr></thead><tbody>${mem.map(m => m.user_id === me.user_id
    ? `<tr><td><input id="mn" value="${esc(m.name)}" aria-label="Your name"></td><td><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></td><td><input id="mp" value="${esc(m.phone)}" aria-label="Your phone"></td><td><input id="mb" value="${esc(m.brings)}" aria-label="What you bring" placeholder="Experience, access, skills"></td></tr>`
    : `<tr><td><b>${esc(m.name || '—')}</b></td><td><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></td><td style="white-space:nowrap">${esc(m.phone)}</td><td>${esc(m.brings)}</td></tr>`).join('')}</tbody></table>
  <p class="lock">You can edit your own row. Your instructor manages who’s on the team.</p>
  <h2>How we work</h2><div class="box">
  <label for="tw1">When and where we meet each week</label><input id="tw1" value="${esc(t.meet)}">
  <label for="tw2">Main channel</label><input id="tw2" value="${esc(t.channel)}">
  <label for="tw3">How we make decisions</label><p class="hint">For example: the owner decides in their area; the team votes on hypothesis changes.</p><textarea id="tw3" rows="2">${esc(t.decide)}</textarea>
  <label for="tw4">What we do when someone falls behind</label><textarea id="tw4" rows="2">${esc(t.behind)}</textarea>
  <label for="tw5">Why this team for this problem</label><p class="hint">The edge you have: experience, access to customers, skills. This becomes your founder-fit answer.</p><textarea id="tw5" rows="2">${esc(t.why_us)}</textarea>
  <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn pri" data-saveteam="1">Save</button></div></div>`;
},

math() {
  const w = Math.max(curWeek(), 1), d = ueCur ?? (ueCur = ueAt(w)), c = ueCalc(d), g = ueCalc(d, 1), first = teamUe()[0]?.data || blankUe(), mN = measuredN(d), lk = lockedFor(w), snaps = teamUe();
  return `<h1>Unit economics</h1><p class="sub">Six numbers, started in Week 1. Every number begins as a guess. Replace guesses with test results as the weeks go on. Each week keeps its own snapshot.</p>
  <div class="row spread" style="margin-bottom:12px"><span class="lock">Editing the Week ${w} snapshot${teamUe().some(u => u.week === w) ? '' : ' (copied from your last one until you change something)'}</span><span id="svst">${savedLbl()}</span></div>
  <div class="grid"><div class="box"><h3>LTV : CAC</h3><div class="result" id="ueR">${c.ratio.toFixed(1)}×</div><p class="lock" id="ueRn">${c.ratio >= 3 ? 'Healthy: 3× or more.' : 'Below 3×. Watch this: find the number that moves it most.'}</p></div>
  <div class="box"><h3>Generous case</h3><div class="result" id="ueG">${g.ratio.toFixed(1)}×</div><p class="lock">Price +25%, cost −25%, customers stay 1.5× longer, reach costs half. <b>Kill line: under 3× here means change the business model this week.</b></p></div>
  <div class="box"><h3>Inputs measured</h3><div class="result" id="ueM">${mN} of 6</div><p class="lock">Target: 4 of 6 by Week ${S.cohort.weeks}.</p></div></div>
  <div class="box"><div class="grid" id="ueOut" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))">${ueOut(c)}</div></div>
  <h2>Inputs</h2><table class="stack"><thead><tr><th>Number</th><th>Now</th><th>Guessed or measured</th><th>Source</th><th>First guess</th></tr></thead><tbody>${UE.map(([k, l, u, h]) => `<tr><td><b>${l}</b><div class="lock">${h}</div></td><td><input type="number" step="any" data-ue="${k}" value="${esc(d[k].v)}" aria-label="${l}${u === '%' ? ' (%)' : u === '$' ? ' ($)' : ''}" ${lk ? 'disabled' : ''}></td><td><div class="seg"><label><input type="radio" name="m${k}" data-uem="${k}" value="g" ${!d[k].m ? 'checked' : ''} ${lk ? 'disabled' : ''}><span>Guessed</span></label><label><input type="radio" name="m${k}" data-uem="${k}" value="m" ${d[k].m ? 'checked' : ''} ${lk ? 'disabled' : ''}><span>Measured</span></label></div></td><td><input data-ues="${k}" placeholder="Test, interview or source" value="${esc(d[k].src)}" ${lk ? 'disabled' : ''}></td><td class="n">${fmtU(u, first[k]?.v)}</td></tr>`).join('')}</tbody></table>
  <p class="lock" id="ueWarn">A number marked measured needs a source.</p>
  <h2>Week by week</h2>${snaps.length ? `<div class="scroll"><table><thead><tr><th>Week</th><th class="n">Price</th><th class="n">Cost to deliver</th><th class="n">LTV</th><th class="n">CAC</th><th class="n">LTV : CAC</th><th class="n">Measured</th></tr></thead><tbody>${snaps.map(s => { const v = { ...blankUe(), ...s.data }, x = ueCalc(v); return `<tr><td>${s.week}</td><td class="n">${fmtU('$', v.price.v)}</td><td class="n">${fmtU('$', v.ctd.v)}</td><td class="n">${usd(x.ltv)}</td><td class="n">${usd(x.cac)}</td><td class="n"><b>${x.ratio.toFixed(1)}×</b></td><td class="n">${measuredN(v)} of 6</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="lock">Snapshots appear here once you save numbers.</p>'}`;
},

dashboard() {
  S.viewTeam = null; nav();
  const w = curWeek(), n = target();
  const rows = S.teams.map(t => {
    const P = S.pull.filter(p => p.team_id === t.id).sort((a, b) => a.week - b.week), e = P.find(p => p.week === w);
    const ivn = S.ivs.filter(i => i.team_id === t.id && i.week === w && counts(i)).length;
    const tests = S.tests.filter(x => x.team_id === t.id), tw = tests.find(x => x.week === w);
    let same = 0; for (let i = P.length - 1; i > 0 && K.every(k => P[i][k] === P[i - 1][k]); i--) same++;
    const u = S.ue.filter(x => x.team_id === t.id).sort((a, b) => a.week - b.week).pop(), ud = u ? { ...blankUe(), ...u.data } : null;
    const past = Array.from({ length: Math.max(0, w - 1) }, (_, i) => tests.find(x => x.week === i + 1)).map(x => x ? res(x) : '<span class="tag">\u2014</span>');
    const why = [w && !e?.submitted_at && ['bad', e ? 'PULL entry not submitted' : 'No PULL entry'], w && !tw && ['bad', 'Test not set up'], w && ivn < n && ['warn', `${ivn} of ${n} interviews`], e?.short_reason && ['warn', 'Short reason given'], same >= 3 && ['warn', `No hypothesis change in ${same} weeks`]].filter(Boolean);
    return { t, e, ivn, tw, past, ud, why, members: S.members.filter(m => m.team_id === t.id).length };
  }).sort((a, b) => b.why.filter(x => x[0] === 'bad').length - a.why.filter(x => x[0] === 'bad').length || b.why.length - a.why.length || a.t.name.localeCompare(b.t.name));
  const need = rows.filter(r => r.why.length).length;
  if (!S.teams.length) return `<h1>All teams</h1><div class="box empty">No teams yet. <a href="#roster">Load the roster</a> to create them.</div>`;
  return `<h1>All teams · ${w ? 'Week ' + w : 'Before Week 1'}</h1><p class="sub">Entries due Wednesday night, before Thursday coaching. <b>${need} of ${rows.length} teams need attention.</b> Click a team to open its pages.</p>
  <table class="stack"><thead><tr><th>Team</th><th>Needs attention</th><th class="n">Interviews</th><th>Week ${w} test</th><th>Earlier tests</th><th class="n">LTV : CAC</th></tr></thead><tbody>${rows.map(r => {
    const tr = r.tw ? res(r.tw) : '<span class="tag bad">Not set up</span>';
    return `<tr class="click" data-team="${r.t.id}" tabindex="0"><td style="white-space:nowrap"><b>${esc(r.t.name)}</b><div class="lock">${r.members} member${r.members === 1 ? '' : 's'} · ${r.e?.submitted_at ? 'Entry submitted' : 'No entry yet'}</div></td><td><div class="why">${r.why.length ? r.why.map(([c, x]) => `<span class="tag ${c}">${x}</span>`).join('') : '<span class="tag ok">On track</span>'}</div></td><td class="n">${r.ivn} / ${n}</td><td>${w ? tr : '—'}</td><td>${r.past.length ? r.past.join(' ') : '<span class="lock">—</span>'}</td><td class="n">${r.ud ? `<b>${ueCalc(r.ud).ratio.toFixed(1)}×</b><div class="lock">${measuredN(r.ud)} of 6 measured</div>` : '<span class="lock">Not started</span>'}</td></tr>`;
  }).join('')}</tbody></table>`;
},

roster() {
  S.viewTeam = null; nav();
  const byTeam = S.teams.map(t => [t, S.members.filter(m => m.team_id === t.id)]), ins = S.members.filter(m => m.role === 'instructor');
  return `<h1>Roster</h1><p class="sub">Add students and instructors, reset passwords, and move people between teams.</p>
  <div class="box"><h3>Add students</h3><p class="hint">One per line: <span class="mono">email, name, team</span>. Teams are created as needed. Existing students are moved if their team changed. You can paste straight from a spreadsheet.</p>
  <textarea id="rin" rows="6" class="mono" placeholder="priya.s@duke.edu, Priya Shah, Team Ledger"></textarea>
  <div class="row" style="margin-top:12px"><button class="btn pri" data-roster="1">Create accounts</button><span class="lock">Each new person gets a temporary password, shown once below. They choose their own when they first sign in.</span></div></div>
  ${rosterOut ? `<div class="box" style="border-color:var(--navy)"><div class="row spread"><h3 style="margin:0">Logins to send</h3><div class="row"><button class="btn" data-copyroster="1">Copy all</button><button class="btn" data-dlroster="1">Download CSV</button></div></div><p class="hint" style="margin-top:8px">Temporary passwords are shown only now. Send each person their own line along with the site address: <span class="mono">${esc(location.origin + location.pathname)}</span></p>
   <table class="stack"><thead><tr><th>Email</th><th>Name</th><th>Team</th><th>Result</th><th>Temporary password</th></tr></thead><tbody>${rosterOut.map(r => `<tr><td>${esc(r.email)}</td><td>${esc(r.name || '')}</td><td>${esc(r.team || (r.role === 'instructor' ? 'Instructor' : ''))}</td><td>${r.status === 'created' ? '<span class="tag ok">Created</span>' : r.status === 'moved' ? '<span class="tag warn">Moved</span>' : r.status === 'exists' ? '<span class="tag">Already on roster</span>' : r.status === 'reset' ? '<span class="tag warn">Password reset</span>' : `<span class="tag bad">Error</span><div class="lock">${esc(r.error)}</div>`}</td><td class="mono">${esc(r.password || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <h2>Teams</h2>${byTeam.length ? byTeam.map(([t, ms]) => `<details ${ms.length ? '' : 'open'}><summary><b>${esc(t.name)}</b><span class="lock">${ms.length} member${ms.length === 1 ? '' : 's'}</span></summary><div>${ms.length ? `<table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Actions</th></tr></thead><tbody>${ms.map(m => `<tr><td>${esc(m.name || '—')}</td><td>${esc(m.email)}</td><td>${m.must_change_password ? '<span class="tag warn">Hasn’t signed in yet</span>' : '<span class="tag ok">Active</span>'}</td><td><div class="row" style="gap:6px"><button class="btn" data-reset="${m.user_id}">Reset password</button><select data-move="${m.user_id}" aria-label="Move ${esc(m.name || m.email)} to team" style="width:auto"><option value="">Move to…</option>${S.teams.filter(x => x.id !== t.id).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><button class="btn danger" data-remove="${m.user_id}">Remove</button></div></td></tr>`).join('')}</tbody></table>` : '<p class="lock">No members. Empty teams can be deleted in Supabase, or reused.</p>'}</div></details>`).join('') : '<p class="lock">No teams yet.</p>'}
  <h2>Instructors</h2><div class="box"><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Actions</th></tr></thead><tbody>${ins.map(m => `<tr><td>${esc(m.name || '—')}</td><td>${esc(m.email)}</td><td>${m.user_id === S.me.user_id ? '<span class="lock">You</span>' : `<div class="row" style="gap:6px"><button class="btn" data-reset="${m.user_id}">Reset password</button><button class="btn danger" data-remove="${m.user_id}">Remove</button></div>`}</td></tr>`).join('')}</tbody></table>
  <h3 style="margin-top:18px">Add an instructor</h3><div class="grid"><div><label for="ie">Email</label><input id="ie" type="email"></div><div><label for="iname">Name</label><input id="iname"></div></div>
  <div class="row" style="margin-top:12px"><button class="btn" data-addins="1">Add instructor</button><span class="lock">Instructors see every team and can manage the roster.</span></div></div>`;
},

settings() {
  S.viewTeam = null; nav(); const c = S.cohort;
  return `<h1>Course settings</h1><p class="sub">Dates drive the week counter, due dates and when entries lock.</p>
  <div class="box"><div class="grid"><div><label for="cn">Course name</label><input id="cn" value="${esc(c.name)}"></div>
  <div><label for="cs">Week 1 starts (a Thursday)</label><input id="cs" type="date" value="${esc(c.start_date)}"><p class="hint" id="csh" style="margin-top:4px"></p></div>
  <div><label for="cw">Number of weeks</label><input id="cw" type="number" min="1" max="20" value="${c.weeks}"></div>
  <div><label for="ci">Target interviews per week</label><input id="ci" type="number" min="0" value="${c.interviews_per_week}"></div></div>
  <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn pri" data-savecohort="1">Save</button></div></div>
  <div class="box"><h3>How the calendar works</h3><p style="margin:0">Each week runs Thursday to Wednesday. Tests launch Thursday after coaching and close by Wednesday. The PULL entry is due Wednesday at 11:59pm. Students can keep editing a week until the end of the following Thursday, then it locks for them. Instructors can always edit.</p></div>`;
},
};

// ---------- detail screens ----------
let ivFull = null;
function ivDetail() {
  const isNew = ivSel === 'new', w = curWeek();
  const v = isNew ? (ivFull ||= { id: null, code: 'New', week: w, held_on: new Date().toISOString().slice(0, 10), interviewee: '', location: '', conducted_by: S.me.name || '', target_match: null, scores: ['', '', '', ''], quotes: ['', '', '', ''], criterion: null, criterion_quote: '', transcript: '', surprises: '', notes: '' }) : ivFull;
  if (!v) return '<p class="lock">Loading…</p>';
  const lk = lockedFor(v.week), dis = lk ? 'disabled' : '';
  const hyp = teamPull().filter(p => p.week < v.week).pop() || teamPull().pop();
  const te = testOf(v.week);
  const tbox = te && te.method === 'iv' ? `<h2>Week ${v.week} test</h2><div class="box"><p style="margin-top:0"><b>Criterion:</b> ${esc(te.action)}</p><div class="seg"><label><input type="radio" name="crit" value="1" ${v.criterion === 1 ? 'checked' : ''} ${dis}><span>Meets it</span></label><label><input type="radio" name="crit" value="0" ${v.criterion === 0 ? 'checked' : ''} ${dis}><span>Doesn’t</span></label></div><input id="ivcq" style="margin-top:8px" placeholder="Quote that shows it (required)" value="${esc(v.criterion_quote)}" ${dis}><p class="lock">This tallies into the Week ${v.week} test automatically.</p></div>`
    : `<div class="box" style="margin-top:18px">${te ? `<b>Week ${v.week} is a practical-test week.</b> This interview counts toward your ${target()} for the week, but isn’t scored against the test.` : `<b>No test set up for Week ${v.week} yet.</b> If it’s an interview test, come back and mark the criterion once it’s set up.`}</div>`;
  const weeks = Array.from({ length: S.cohort.weeks + 1 }, (_, i) => i).filter(i => isIns() || !lockedFor(i) || i === v.week);
  return `<button class="back" data-back="iv">← All interviews</button><h1>${esc(v.code)}${isNew ? ' interview' : ''}</h1><p class="sub">Week ${v.week} interview${lk ? ' · locked' : ''}</p>
  ${hyp ? `<div class="box quote"><div class="k">The hypothesis you’re testing</div>${pullSent(hyp)}</div>` : ''}
  <div class="grid"><div><label for="ivwho">Interviewee (role, company)</label><input id="ivwho" value="${esc(v.interviewee)}" ${dis}></div><div><label for="ivdate">Date</label><input id="ivdate" type="date" value="${esc(v.held_on || '')}" ${dis}></div><div><label for="ivwk">Counts in week</label><select id="ivwk" ${dis}>${weeks.map(i => `<option value="${i}" ${i === v.week ? 'selected' : ''}>${i ? 'Week ' + i : 'Before Week 1'}</option>`).join('')}</select></div><div><label for="ivwhere">Where</label><input id="ivwhere" value="${esc(v.location)}" ${dis}></div><div><label for="ivby">Conducted by</label><input id="ivby" value="${esc(v.conducted_by)}" ${dis}></div><div><label for="ivmatch">Matches the target customer?</label><select id="ivmatch" ${dis}><option value="" ${!v.target_match ? 'selected' : ''}>Choose…</option><option ${v.target_match === 'Yes' ? 'selected' : ''}>Yes</option><option ${v.target_match === 'No' ? 'selected' : ''}>No</option></select></div></div>
  ${tbox}
  <label for="ivtr">Transcript</label><textarea id="ivtr" rows="6" placeholder="Paste transcript" ${dis}>${esc(v.transcript)}</textarea>
  <h2>PULL scorecard</h2><p class="hint">Mark all four. Confirmed and contradicted each need a quote from the transcript.</p><div class="box">${SCN.map((f, j) => `<div class="sc"><b>${f}</b><div><div class="seg">${[['c', 'Confirmed'], ['x', 'Contradicted'], ['n', "Didn't come up"]].map(([k, t]) => `<label><input type="radio" name="s${j}" value="${k}" ${v.scores[j] === k ? 'checked' : ''} ${dis}><span>${t}</span></label>`).join('')}</div><input id="q${j}" style="margin-top:8px" placeholder="Supporting quote (required if confirmed or contradicted)" value="${esc(v.quotes[j])}" ${dis}></div></div>`).join('')}</div>
  <label for="ivsur">Surprises: anything outside the current hypothesis</label><textarea id="ivsur" ${dis}>${esc(v.surprises)}</textarea>
  <label for="ivnotes">Other notes</label><textarea id="ivnotes" ${dis}>${esc(v.notes)}</textarea>
  ${lk ? '' : `<div class="row" style="margin-top:14px"><button class="btn pri" data-saveiv="1">Save interview</button>${isNew ? '' : '<button class="btn danger" data-deliv="1">Delete</button>'}<span class="lock">Saves even if incomplete. The log shows whether it counts toward your ${target()}.</span></div>`}`;
}

let newEx = null;
function exDetail() {
  const isNew = exSel === 'new';
  const e = isNew ? newEx : teamTests().find(x => x.id === exSel);
  if (!e) return '<p class="lock">Not found.</p>';
  const dis = isNew ? '' : 'disabled';
  const method = `<label for="xM">Method</label><select id="xM" ${dis}><option value="iv" ${e.method === 'iv' ? 'selected' : ''}>Discovery interviews</option><option value="prac" ${e.method === 'prac' ? 'selected' : ''}>Practical test</option></select>
  ${e.method === 'prac' ? `<label for="xKind">Type of practical test</label><select id="xKind" ${dis}>${KINDS.map(k => `<option ${k === e.kind ? 'selected' : ''}>${k}</option>`).join('')}</select>
  <label for="xd">How the test works</label><p class="hint" id="hxd">What you’ll build or offer, exactly what people see (including any price), how you’ll reach them, and the dates it runs. Someone outside the team should be able to rerun it from this description.</p><textarea id="xd" aria-describedby="hxd" rows="4" ${dis}>${esc(e.design)}</textarea>
  <label>Unit economics numbers this test measures</label><p class="hint">Pick the guesses this test will replace with a measured number. Optional, but most practical tests should measure at least one.</p><div class="row">${UE.map(([k, l]) => `<label style="font-weight:400;margin:0;display:flex;gap:6px;align-items:center"><input type="checkbox" data-meas="${k}" style="width:auto" ${dis} ${(e.measures || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>`
    : `<label for="xd">Who you’ll interview and how you’ll ask</label><p class="hint" id="hxd">Where you’ll find them, and the question that gets at the criterion without leading. Ask about the last time it happened, not whether they’d want a fix.</p><textarea id="xd" aria-describedby="hxd" rows="3" ${dis}>${esc(e.design)}</textarea>`}`;
  const kill = e.method === 'iv' ? `<h3 style="margin-top:16px">Kill line</h3><label for="xAct">What counts as a yes</label><p class="hint">Something they did, not something they said. “Spent $X or N hours on it” beats “says it’s frustrating”.</p><input id="xAct" ${dis} value="${esc(e.action)}"><div class="grid"><div><label for="xN">Target-customer interviews (5 minimum)</label><input id="xN" type="number" min="5" ${dis} value="${esc(e.n)}"></div><div><label for="xPass">Minimum yeses to pass</label><input id="xPass" type="number" min="1" ${dis} value="${esc(e.pass)}"></div></div>`
    : `<h3 style="margin-top:16px">Kill line</h3><div class="grid"><div><label for="xAct">Action measured</label><input id="xAct" ${dis} value="${esc(e.action)}"></div><div><label for="xN">People exposed</label><input id="xN" type="number" min="1" ${dis} value="${esc(e.n)}"></div><div><label for="xPass">Minimum to pass</label><input id="xPass" type="number" min="1" ${dis} value="${esc(e.pass)}"></div></div><p class="lock">Separate from the test: ${target()} target-customer interviews are still due this week.</p>`;
  const setup = `<div class="box"><div class="row spread"><h2 style="margin:0">Setup · Thursday, after coaching</h2>${isNew ? '' : '<span class="lock">Locked on save</span>'}</div>
  <div class="grid"><div><label for="xName">Test name</label><input id="xName" ${dis} value="${esc(e.name)}"></div><div><label for="xEl">PULL element tested</label><select id="xEl" ${dis}>${F.map(x => `<option ${x === e.element ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
  ${method}<label for="xPred">Prediction</label><p class="hint">The result you expect and why. This is the outcome, not the setup.</p><input id="xPred" ${dis} value="${esc(e.prediction)}">${kill}
  ${isNew ? '<div id="xerr"></div><div class="row" style="margin-top:14px"><button class="btn pri" data-saveex="1">Save and lock setup</button><span class="lock">After saving, the setup can’t be changed. Your instructor can fix mistakes.</span></div>' : ''}</div>`;
  const top = `<button class="back" data-back="ex">← All tests</button>`;
  if (isNew) return top + `<h1>Set up Week ${e.week} test</h1><p class="sub">Launches Thursday ${fmtD(weekStart(e.week))}, right after coaching. Must end by Wednesday ${fmtD(weekDue(e.week))}. Choose discovery interviews or a practical test.</p>` + setup;
  if (!launched(e.week)) return top + `<h1>Week ${e.week}: ${esc(e.name)}</h1><p class="sub">${e.method === 'iv' ? 'Interview test' : 'Practical test'} · set up and locked</p>` + setup + `<div class="box quote"><b>Launches Thursday ${fmtD(weekStart(e.week))}, right after coaching.</b> ${e.method === 'iv' ? `Interviews logged in Week ${e.week} will be scored against the criterion and tallied automatically.` : 'Close-out opens once it’s running'} and must be done by Wednesday ${fmtD(weekDue(e.week))}, before the Week ${e.week} PULL entry.</div>`;
  const open = !e.closed_at && !lockedFor(e.week), o = outcome(e);
  const out = e.method === 'iv' ? `<div class="grid"><div><label>Target-customer interviews logged</label><input disabled value="${o.reached}"></div><div><label>Met the criterion</label><input disabled value="${o.got}"></div></div><p class="lock">Tallied from the interview log. Teams can’t edit these numbers.</p>`
    : `<div class="grid"><div><label for="xr">People actually reached</label><input id="xr" type="number" min="0" value="${e.reached ?? ''}" ${open ? '' : 'disabled'}></div><div><label for="xg">Took the action</label><input id="xg" type="number" min="0" value="${e.got ?? ''}" ${open ? '' : 'disabled'}></div></div>`;
  return top + `<h1>Week ${e.week}: ${esc(e.name)}</h1><p class="sub">${e.method === 'iv' ? 'Interview test' : 'Practical test' + (e.kind ? ' · ' + esc(e.kind) : '')}</p>` + setup + `
  <div class="box"><h2 style="margin:0 0 4px">Close-out · by Wednesday ${fmtD(weekDue(e.week))}, before the PULL entry</h2>${out}
  <div id="xres" style="margin:16px 0"></div>
  ${e.method === 'prac' ? `<label for="xev">Evidence (screenshot, export or link)</label><input id="xev" value="${esc(e.evidence)}" ${open ? '' : 'disabled'}>` : ''}
  <label for="xsur">What surprised you?</label><textarea id="xsur" ${open ? '' : 'disabled'}>${esc(e.surprise)}</textarea>
  <label for="xmean">What it means for the PULL hypothesis</label><textarea id="xmean" ${open ? '' : 'disabled'}>${esc(e.meaning)}</textarea>
  <p class="lock">This answer carries into this week’s PULL entry, under “What we learned.”</p>
  ${e.measures?.length ? `<div class="box"><b>Update unit economics.</b> This test measures ${e.measures.map(k => UE.find(u => u[0] === k)[1].toLowerCase()).join(' and ')}. ${e.measures.includes('conv') ? (e.closed_at ? 'The measured conversion was saved to Unit economics with this test as the source.' : 'On close-out, the measured conversion replaces the guess on the Unit economics page, with this test as the source.') : ''} <a href="#math">Open unit economics</a></div>` : ''}
  ${open ? '<div class="row"><button class="btn pri" data-closeex="1">Close out test</button><span class="lock">Locks the result and sends it to this week’s PULL entry.</span></div>' : e.closed_at ? `<p class="lock">Closed out ${fmtD(new Date(e.closed_at))}.</p>` : '<p class="lock">This week is locked.</p>'}</div>`;
}
function calc() {
  const o = $('xres'); if (!o || exSel === 'new') return; const e = teamTests().find(x => x.id === exSel); if (!e) return;
  let r, g;
  if (e.method === 'iv') ({ reached: r, got: g } = tally(e));
  else { if ($('xr').value === '' || $('xg').value === '') { o.innerHTML = '<p class="lock">Enter results to see pass or fail against the kill line.</p>'; return; } r = +$('xr').value; g = +$('xg').value; }
  const ok = g >= e.pass;
  o.innerHTML = `<div class="result">${ok ? 'Pass' : 'Fail'} · ${g} of ${r}</div><div class="meter"><i style="width:${Math.min(100, g / e.n * 100)}%"></i><b style="left:${Math.min(100, e.pass / e.n * 100)}%"></b></div><p class="lock">Kill line: ${e.pass} of ${e.n}. Marked automatically.${e.method === 'prac' && r < e.n ? ` Reached ${r} of ${e.n} planned.` : ''}</p>`;
}
function ueOut(c) { return [['Contribution per sale', usd(c.contrib), Math.round(c.margin * 100) + '% margin'], ['Customer lifetime value', usd(c.ltv), 'contribution × purchases × years'], ['Cost to acquire a customer', usd(c.cac), 'reach cost ÷ share who buy'], ['Payback', c.payback ? c.payback.toFixed(1) + ' months' : '—', 'months of contribution to earn back CAC']].map(([a, b, d]) => `<div><div class="lock">${a}</div><div style="font-size:22px;font-weight:700">${b}</div><div class="lock">${d}</div></div>`).join(''); }

// ---------- per-view hooks ----------
let ueCur = null;
const after = {
  experiments: calc,
  settings() { const h = () => { const v = $('cs').value; const d = v && new Date(v + 'T00:00:00'); $('csh').textContent = d ? (d.getDay() === 4 ? 'Thursday ✓' : `That’s a ${d.toLocaleDateString('en-US', { weekday: 'long' })}. Weeks are meant to start on Thursday.`) : ''; }; $('cs').oninput = h; h(); },
};

// ---------- saving ----------
async function saveIv() {
  const g = id => $(id), isNew = ivSel === 'new';
  const row = {
    week: +g('ivwk').value, held_on: g('ivdate').value || null, interviewee: g('ivwho').value.trim() || 'Unnamed interviewee', location: g('ivwhere').value, conducted_by: g('ivby').value,
    target_match: g('ivmatch').value || null, scores: [0, 1, 2, 3].map(j => document.querySelector(`input[name=s${j}]:checked`)?.value || ''), quotes: [0, 1, 2, 3].map(j => g('q' + j).value),
    surprises: g('ivsur').value, notes: g('ivnotes').value, transcript: g('ivtr').value,
  };
  const cr = document.querySelector('input[name=crit]:checked'); row.criterion = cr ? +cr.value : (isNew ? null : ivFull.criterion); if (g('ivcq')) row.criterion_quote = g('ivcq').value;
  try {
    if (isNew) await q(sb.from('interviews').insert({ ...row, team_id: T(), code: 'new' }));
    else await q(sb.from('interviews').update(row).eq('id', ivSel));
    await reload('interviews'); ivSel = null; ivFull = null; toast('Interview saved'); render();
  } catch (e) { fail(e); }
}
async function saveEx() {
  const g = id => $(id), v = id => (g(id)?.value || '').trim();
  const miss = [['xName', 'test name'], ['xd', 'how the test works'], ['xPred', 'prediction'], ['xAct', 'what counts'], ['xN', 'how many people'], ['xPass', 'minimum to pass']].filter(([id]) => !v(id)).map(x => x[1]);
  const m = g('xM').value; if (m === 'iv' && v('xN') && +v('xN') < 5) miss.push('at least 5 interviews');
  if (v('xN') && v('xPass') && +v('xPass') > +v('xN')) miss.push('a minimum no bigger than the total');
  if (miss.length) { g('xerr').innerHTML = `<div class="err"><b>Still needed:</b> ${miss.join(', ')}.</div>`; return; }
  try {
    await q(sb.from('tests').insert({ team_id: T(), week: newEx.week, method: m, kind: m === 'prac' ? g('xKind').value : '', name: v('xName'), element: g('xEl').value, design: v('xd'), prediction: v('xPred'), action: v('xAct'), n: +v('xN'), pass: +v('xPass'), measures: [...document.querySelectorAll('[data-meas]:checked')].map(c => c.dataset.meas) }));
    await reload('tests'); newEx = null; exSel = null; toast('Test saved and locked'); render();
  } catch (e) { fail(e); }
}
async function closeEx() {
  const e = teamTests().find(x => x.id === exSel), g = id => $(id), upd = { surprise: g('xsur').value, meaning: g('xmean').value, closed_at: new Date().toISOString() };
  if (e.method === 'prac') { if (g('xr').value === '' || g('xg').value === '') { g('xres').innerHTML = '<div class="err"><b>Enter both numbers</b> before closing out.</div>'; return; } upd.reached = +g('xr').value; upd.got = +g('xg').value; upd.evidence = g('xev').value; }
  if (!confirm('Close out this test? The result locks and can’t be changed.')) return;
  try {
    const d = await q(sb.from('tests').update(upd).eq('id', e.id).select().single());
    const o = outcome(d);
    if ((d.measures || []).includes('conv') && o.reached) {
      const w = Math.max(curWeek(), 1), data = ueAt(w); data.conv = { v: +(o.got / o.reached * 100).toFixed(1), m: true, src: `Week ${d.week} test: ${o.got} of ${o.reached}` };
      await q(sb.from('unit_econ').upsert({ team_id: T(), week: w, data }, { onConflict: 'team_id,week' })); await reload('unit_econ'); ueCur = null;
    }
    const cur = teamPull().find(p => p.week === d.week);
    const line = `Week ${d.week} test ${o.got >= d.pass ? 'passed' : 'failed'}: ${o.got} of ${o.reached} against a kill line of ${d.pass} of ${d.n}. ${d.meaning}`.trim();
    if (!cur || !cur.learned) { const ce = curEntry(); if (pullWeek() === d.week) { editPull('learned', line); } }
    await reload('tests'); toast('Test closed out'); render();
  } catch (err) { fail(err); }
}
const saveUe = debounce(async () => {
  const w = Math.max(curWeek(), 1); setSave('busy');
  try { await q(sb.from('unit_econ').upsert({ team_id: T(), week: w, data: ueCur }, { onConflict: 'team_id,week' })); await reload('unit_econ'); setSave('ok'); }
  catch (e) { setSave('err'); fail(e); }
}, 700);

// ---------- events ----------
M.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-tab],[data-i],[data-e],[data-new],[data-back],[data-saveiv],[data-deliv],[data-saveex],[data-closeex],[data-submit],[data-revert],[data-ev],[data-team],[data-saveteam],[data-roster],[data-copyroster],[data-dlroster],[data-reset],[data-remove],[data-addins],[data-savecohort]');
  if (!t) return; const d = t.dataset;
  if (d.saveiv) return saveIv();
  if (d.deliv) { if (!confirm('Delete this interview?')) return; try { await q(sb.from('interviews').delete().eq('id', ivSel)); await reload('interviews'); ivSel = null; ivFull = null; render(); } catch (e) { fail(e); } return; }
  if (d.saveex) return saveEx();
  if (d.closeex) return closeEx();
  if (d.submit) { const { cur } = curEntry(); if (!confirm('Submit this entry? You can keep editing until Thursday coaching, but it will show as submitted.')) return; try { await savePullNow(); const r = await q(sb.from('pull_entries').update({ submitted_at: new Date().toISOString() }).eq('team_id', T()).eq('week', pullWeek()).select().single()); S.pull = S.pull.filter(p => p.id !== r.id).concat(r); toast('Submitted'); render(); } catch (e) { fail(e); } return; }
  if (d.revert) { const { prev } = curEntry(); editPull(d.revert, prev[d.revert]); render(); return; }
  if (d.ev) { const { cur } = curEntry(); const ev2 = cur.evidence.includes(d.ev) ? cur.evidence.filter(x => x !== d.ev) : [...cur.evidence, d.ev]; editPull('evidence', ev2); render(); return; }
  if (d.tab) { tab = d.tab; render(); return; }
  if (d.team) { S.viewTeam = d.team; ueCur = null; location.hash = 'home'; render(); return; }
  if (d.i) { ivSel = d.i; ivFull = null; render(); try { ivFull = await q(sb.from('interviews').select('*').eq('id', d.i).single()); render(); } catch (e) { fail(e, 'Couldn’t load'); } return; }
  if (d.e) { ev.preventDefault(); exSel = d.e; if (location.hash !== '#experiments') history.replaceState(null, '', '#experiments'); render(); return; }
  if (d.new === 'iv') { ivSel = 'new'; ivFull = null; render(); return; }
  if (d.new === 'ex') { exSel = 'new'; newEx = { week: +d.wk, method: 'iv', kind: '', name: '', element: 'Target customer', design: '', prediction: '', action: '', n: '', pass: '', measures: [] }; render(); return; }
  if (d.back) { ivSel = null; exSel = null; ivFull = null; render(); return; }
  if (d.saveteam) {
    const g = id => $(id).value;
    try {
      await q(sb.from('teams').update({ name: g('tn').trim() || team().name, venture: g('tv'), meet: g('tw1'), channel: g('tw2'), decide: g('tw3'), behind: g('tw4'), why_us: g('tw5') }).eq('id', T()));
      if ($('mn')) await q(sb.from('members').update({ name: g('mn'), phone: g('mp'), brings: g('mb') }).eq('user_id', S.me.user_id));
      await Promise.all([reload('teams'), reload('members')]); toast('Saved'); render();
    } catch (e) { fail(e); } return;
  }
  if (d.roster) {
    const rows = $('rin').value.split(/\n/).map(l => l.split(/\t|,/).map(s => s.trim())).filter(r => r[0]).map(([email, name, team]) => ({ email, name, team }));
    if (!rows.length) return toast('Paste at least one line', true);
    t.disabled = true; t.textContent = 'Creating…';
    try { const { data, error } = await sb.functions.invoke('admin', { body: { action: 'load_roster', rows } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); rosterOut = data.results; await Promise.all([reload('teams'), reload('members')]); render(); }
    catch (e) { fail(e, 'Roster not loaded'); t.disabled = false; t.textContent = 'Create accounts'; } return;
  }
  if (d.addins) {
    const email = $('ie').value.trim(); if (!email) return toast('Enter an email', true);
    try { const { data, error } = await sb.functions.invoke('admin', { body: { action: 'load_roster', rows: [{ email, name: $('iname').value.trim(), role: 'instructor' }] } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); rosterOut = data.results; await reload('members'); render(); }
    catch (e) { fail(e, 'Not added'); } return;
  }
  if (d.copyroster || d.dlroster) {
    const site = location.origin + location.pathname, lines = rosterOut.filter(r => r.password);
    if (d.copyroster) { await navigator.clipboard.writeText(lines.map(r => `${r.name || r.email}: sign in at ${site} with ${r.email} and temporary password ${r.password}`).join('\n')); toast('Copied'); }
    else { const csv = 'email,name,team,temporary_password,site\n' + lines.map(r => [r.email, r.name, r.team, r.password, site].map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'logins.csv'; a.click(); }
    return;
  }
  if (d.reset) {
    const m = S.members.find(x => x.user_id === d.reset); if (!confirm(`Reset the password for ${m.name || m.email}? Their current password stops working.`)) return;
    try { const { data, error } = await sb.functions.invoke('admin', { body: { action: 'reset_password', user_id: d.reset } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); rosterOut = [{ email: data.email, name: m.name, team: S.teams.find(x => x.id === m.team_id)?.name, status: 'reset', password: data.password }]; await reload('members'); render(); }
    catch (e) { fail(e, 'Not reset'); } return;
  }
  if (d.remove) {
    const m = S.members.find(x => x.user_id === d.remove); if (!confirm(`Remove ${m.name || m.email}? Their login is deleted. Their team’s work stays.`)) return;
    try { const { error } = await sb.functions.invoke('admin', { body: { action: 'remove_member', user_id: d.remove } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); await reload('members'); toast('Removed'); render(); }
    catch (e) { fail(e, 'Not removed'); } return;
  }
  if (d.savecohort) {
    try { await q(sb.from('cohorts').update({ name: $('cn').value.trim(), start_date: $('cs').value, weeks: +$('cw').value, interviews_per_week: +$('ci').value }).eq('id', S.cohort.id)); S.cohort = await q(sb.from('cohorts').select('*').single()); toast('Saved'); render(); }
    catch (e) { fail(e); } return;
  }
});
async function savePullNow() { const { draft } = curEntry(); if (draft) editPull('who', curEntry().cur.who); await new Promise(r => setTimeout(r, 800)); }

M.addEventListener('change', async ev => {
  const el = ev.target;
  if (el.id === 'xM' && newEx) { const g = id => $(id)?.value ?? ''; Object.assign(newEx, { name: g('xName'), element: g('xEl'), prediction: g('xPred'), design: g('xd'), action: g('xAct'), n: g('xN'), pass: g('xPass'), method: el.value }); render(); return; }
  if (el.dataset.move) {
    try { const { error } = await sb.functions.invoke('admin', { body: { action: 'move_member', user_id: el.dataset.move, team_id: el.value } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); await reload('members'); toast('Moved'); render(); }
    catch (e) { fail(e, 'Not moved'); }
  }
  if (el.dataset.uem) { ueCur[el.dataset.uem].m = el.value === 'm'; uePaint(); saveUe(); }
});
M.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('tr.click')) ev.target.click(); });
const refreshSub = debounce(() => { const box = $('subbox'); if (!box || tab !== 'journal') return; const tmp = document.createElement('div'); tmp.innerHTML = V.pull(); const nb = tmp.querySelector('#subbox'); if (nb) box.innerHTML = nb.innerHTML; }, 250);
function uePaint() {
  const c = ueCalc(ueCur), g = ueCalc(ueCur, 1);
  $('ueR').textContent = c.ratio.toFixed(1) + '×'; $('ueRn').textContent = c.ratio >= 3 ? 'Healthy: 3× or more.' : 'Below 3×. Watch this: find the number that moves it most.';
  $('ueG').textContent = g.ratio.toFixed(1) + '×'; $('ueM').textContent = measuredN(ueCur) + ' of 6'; $('ueOut').innerHTML = ueOut(c);
  const bad = UE.filter(([k]) => ueCur[k].m && !String(ueCur[k].src).trim()).map(x => x[1]);
  $('ueWarn').innerHTML = bad.length ? `<span class="tag warn">Add a source for: ${bad.join(', ')}</span>` : 'A number marked measured needs a source.';
}
M.addEventListener('input', ev => {
  const el = ev.target, d = el.dataset;
  if (d.ue) { ueCur[d.ue].v = el.value === '' ? '' : +el.value; uePaint(); saveUe(); return; }
  if (d.ues) { ueCur[d.ues].src = el.value; uePaint(); saveUe(); return; }
  if (el.id === 'xr' || el.id === 'xg') { calc(); return; }
  if (d.pf) { editPull(d.pf, el.value); refreshSub(); return; }
  if (d.pk) {
    editPull(d.pk, el.value); const { cur, prev } = curEntry();
    if (prev) $('ind' + d.pk).innerHTML = cur[d.pk] !== prev[d.pk] ? `<span class="tag warn">Changed from ${prev.week ? 'Week ' + prev.week : 'start'}</span> <button class="back act" style="min-height:0;padding:0 0 0 6px;font-size:13px" data-revert="${d.pk}">Revert</button>` : `<span class="lock">Same as ${prev.week ? 'Week ' + prev.week : 'start'}</span>`;
    $('psent').innerHTML = pullSent(cur); refreshSub();
  }
});

sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && S.me) { S.me = null; loginScreen(); } });
start();
