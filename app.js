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
const UE = [['price', 'Price per sale', '$', 'What one customer pays you for one purchase.'],
  ['ctd', 'Cost to deliver one sale', '$', 'Everything it takes to deliver once: team hours at a real wage, software, fees, AI calls.'],
  ['freq', 'Purchases per customer per year', '#', 'How often the same customer buys in a year.'],
  ['life', 'Years a customer stays', '#', 'Under a year is fine: write 0.5.'],
  ['reach', 'Cost to reach one prospect', '$', 'Ads, events and outreach time, divided by people reached.'],
  ['conv', 'Share of prospects who buy', '%', 'Out of every 100 people you reach, how many buy.']];
const KINDS = ['Landing page', 'Pre-sale', 'Pilot offer', 'Concierge run', 'Fake door', 'Other'];

// ---------- state ----------
const S = { me: null, cohort: null, teams: [], members: [], people: [], pull: [], ivs: [], tests: [], ue: [], viewTeam: null };
let memEdit = null, memDel = null;
let ivSel = null, exSel = null, tab = 'journal', rosterOut = null;
const isIns = () => S.me?.role === 'instructor';
const T = () => isIns() ? S.viewTeam : S.me.team_id;
const team = () => S.teams.find(t => t.id === T());
const mine = arr => arr.filter(r => r.team_id === T());
const teamPull = () => mine(S.pull).sort((a, b) => a.week - b.week);
const teamIvs = () => mine(S.ivs).sort((a, b) => b.code.localeCompare(a.code, undefined, { numeric: true }));
const teamTests = () => mine(S.tests).sort((a, b) => a.week - b.week);
const target = () => S.cohort.interviews_per_week;
const tStart = () => S.cohort.tracker_start_week || 3;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const IC = { edit: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>', del: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>' };
const teamPeople = () => S.people.filter(p => p.team_id === T()).sort((a, b) => a.name.localeCompare(b.name));
const signBox = (name, sel, dis) => { const s = Array.isArray(sel) ? sel : String(sel || '').split(', ').filter(Boolean), ps = teamPeople(); return ps.length ? `<div class="sign" role="group">${ps.map(m => `<label><input type="checkbox" name="${name}" value="${esc(m.name)}" ${s.includes(m.name) ? 'checked' : ''} ${dis ? 'disabled' : ''}> ${esc(m.name)}</label>`).join('')}</div>` : '<p class="lock" style="margin:0">Add your team members on the <a href="#home">Home page</a> first, so you can sign your work.</p>'; };
const signed$ = name => [...document.querySelectorAll(`input[name=${name}]:checked`)].map(c => c.value);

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
// the hypothesis in force: latest submitted entry whose Thursday coaching has started
const curHyp = () => { const a = teamPull(), sub = a.filter(p => p.submitted_at); return sub.filter(p => Date.now() >= weekStart(p.week + 1)).pop() || sub.pop() || a[a.length - 1] || null; };
const pullSent = v => { const f = k => `<b>${esc(lc(String(v?.[k] || '…').trim().replace(/\.$/, '') || '…'))}</b>`; return `<p class="pullsent">We believe that ${f('who')} need to ${f('project')} because ${f('unavoidable')}. Their current options are ${f('looking')} but those options are lacking because ${f('lacking')}.</p>`; };
const pullDl = v => `<dl class="pull">${K.map((k, i) => `<dt>${F[i]}</dt><dd>${esc(cap(v[k]))}</dd>`).join('')}</dl>`;
const scTag = s => ({ c: '<span class="tag ok">Confirmed</span>', x: '<span class="tag bad">Contradicted</span>', n: '<span class="tag">Didn\'t come up</span>' }[s] || '');
const dots = sc => sc.map((x, j) => `<span class="dot ${x === 'c' ? '' : x === 'x' ? 'bad' : 'idle'}" title="${SCN[j]}: ${SCW[x]}" aria-label="${SCN[j]}: ${SCW[x]}" role="img"></span>`).join('');
const usd = x => '$' + Math.round(x).toLocaleString('en-US');
const fmtU = (u, v) => v === '' || v == null ? '—' : u === '$' ? usd(v) : u === '%' ? v + '%' : String(v);

// Unit economics: a live calculator only. Nothing is saved.
const ueStart = () => ({ price: 1500, ctd: 750, freq: 1, life: 1.5, reach: 30, conv: 7.5 });
function ueCalc(d) {
  const [p, c, f, l, r, cv] = ['price', 'ctd', 'freq', 'life', 'reach', 'conv'].map(k => +d[k] || 0);
  const contrib = p - c, cac = cv > 0 ? r / (cv / 100) : 0, ltv = contrib * f * l, ratio = cac > 0 ? ltv / cac : 0, payback = contrib > 0 && f > 0 ? cac / (contrib * f / 12) : 0;
  return { contrib, cac, ltv, ratio, payback, margin: p ? contrib / p : 0 };
}
const ratioNote = c => c.ratio >= 3 ? 'Healthy: 3× or more.' : 'Below 3×. Watch this: find the number that moves it most.';

// ---------- data ----------
const IVCOLS = 'id,team_id,code,week,held_on,interviewee,location,conducted_by,target_match,scores,quotes,criterion,criterion_quote,surprises,hyp,created_at';
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
async function loadAll() {
  const [teams, members, people, pull, ivs, tests] = await Promise.all([
    q(sb.from('teams').select('*').order('name')),
    q(sb.from('members').select('*').order('name')),
    q(sb.from('team_people').select('*').order('name')),
    q(sb.from('pull_entries').select('*')),
    q(sb.from('interviews').select(IVCOLS)),
    q(sb.from('tests').select('*')),
  ]);
  Object.assign(S, { teams, members, people, pull, ivs, tests });
}
async function reload(tbl) {
  const map = { team_people: 'people', pull_entries: 'pull', interviews: 'ivs', tests: 'tests', unit_econ: 'ue', teams: 'teams', members: 'members' };
  S[map[tbl]] = await q(sb.from(tbl).select(tbl === 'interviews' ? IVCOLS : '*'));
}

// ---------- gate screens ----------
function gate(html) { $('app').hidden = true; const g = $('gate'); g.hidden = false; g.innerHTML = html; }
function loginScreen(msg) {
  gate(`<form class="box" id="loginF"><div class="brand" style="padding:0;margin-bottom:12px"><span class="mark" aria-hidden="true">NV</span><div><b>New Ventures</b><small>Course tracker</small></div></div>
  <h1 style="font-size:22px">Sign in</h1><p class="sub" style="margin-bottom:0">Use your team’s username and the temporary password your instructor gave you.</p>
  <label for="le">Username</label><input id="le" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required>
  <label for="lp">Password</label><input id="lp" type="password" autocomplete="current-password" required>
  ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
  <button class="btn pri" style="width:100%;justify-content:center;margin-top:18px">Sign in</button>
  <p class="lock" style="margin-bottom:0">Forgot your password? Ask your instructor to reset it.</p></form>`);
  $('loginF').onsubmit = async ev => {
    ev.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: (v => v.includes('@') ? v : v + '@example.com')($('le').value.trim().toLowerCase()), password: $('lp').value });
    if (error) return loginScreen(error.message === 'Invalid login credentials' ? 'That username and password don’t match.' : error.message);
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
    if (!S.me) { await sb.auth.signOut(); return loginScreen('This login isn’t on a course. Ask your instructor.'); }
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
const stuNav = [['home', 'Home'], ['pull', 'PULL journal'], ['interviews', 'Interview Log'], ['experiments', 'Weekly tests'], ['math', 'Unit economics']];
const insNav = [['dashboard', 'All teams'], ['roster', 'Team logins'], ['settings', 'Course settings']];
function pages() { return isIns() ? (S.viewTeam ? [...insNav, ...stuNav] : insNav) : stuNav; }
function view() { const h = location.hash.slice(1), n = pages().map(x => x[0]); return n.includes(h) ? h : n[0]; }
function nav() {
  const cur = view(), w = curWeek();
  $('who').textContent = isIns() ? 'Instructor' : (team()?.name || '');
  $('wk').innerHTML = w === 0
    ? `<small><span>Starts ${fmtD(startD())}</span><span>${S.cohort.weeks} weeks</span></small>`
    : `<small><span>Class week ${w}</span><span>${fmtD(weekStart(w))} – ${fmtD(weekDue(w))}</span></small><small><span>Tracker: Weeks ${tStart()}–${S.cohort.weeks}</span></small><div class="steps" aria-hidden="true" style="grid-template-columns:repeat(${Math.max(1, S.cohort.weeks - tStart() + 1)},1fr)">${Array.from({ length: Math.max(1, S.cohort.weeks - tStart() + 1) }, (_, i) => `<i class="${tStart() + i < w ? 'done' : tStart() + i === w ? 'now' : ''}"></i>`).join('')}</div>`;
  const link = ([h, t]) => `<a href="#${h}" class="${cur === h ? 'on' : ''}">${t}</a>`;
  $('nav').innerHTML = isIns()
    ? insNav.map(link).join('') + (S.viewTeam ? `<div class="navsect">${esc(team()?.name)}</div>` + stuNav.map(link).join('') : '')
    : stuNav.map(link).join('');
}
function render() {
  nav(); const v = view(); if (v !== 'math') ueCur = null;
  M.innerHTML = (isIns() && stuNav.some(x => x[0] === v) ? `<div class="banner"><span>Viewing <b>${esc(team()?.name)}</b> as instructor. Read-only.</span><a href="#dashboard">← All teams</a></div>` : '') + V[v]();
  if (isIns() && stuNav.some(x => x[0] === v)) { M.querySelectorAll('input,textarea,select,[data-ev]').forEach(el => el.disabled = true); M.querySelectorAll('[data-saveiv],[data-deliv],[data-saveex],[data-closeex],[data-submit],[data-revert],[data-new],[data-saveteam],[data-memedit],[data-memdel],[data-memnew],[data-memsave],[data-closeex],[data-resetall]').forEach(el => el.hidden = true); }
  after[v]?.(); window.scrollTo(0, 0);
}
addEventListener('hashchange', () => { ivSel = null; exSel = null; exWork = null; if (S.me) render(); });

// ---------- autosave status ----------
let saveState = 'idle';
const savedLbl = () => saveState === 'busy' ? '<span class="saved busy">Saving…</span>' : saveState === 'err' ? '<span class="saved err">Not saved</span>' : saveState === 'ok' ? '<span class="saved">Saved</span>' : '';
function setSave(s) { saveState = s; const el = $('svst'); if (el) el.innerHTML = savedLbl(); }

// ---------- PULL entry editing ----------
const pullWeek = () => { const w = curWeek(); return w >= tStart() ? w : 0; };
function curEntry() {
  const w = pullWeek(), all = teamPull(), ex = all.find(p => p.week === w);
  const prev = all.filter(p => p.week < w).pop() || null;
  if (ex) return { cur: ex, prev, draft: false };
  const base = { team_id: T(), week: w, learned: '', evidence: [], plan: '', decisions: '', short_reason: '', signed_by: [], submitted_at: null };
  K.forEach(k => base[k] = prev ? prev[k] : '');
  return { cur: base, prev, draft: true };
}
const savePull = debounce(async () => {
  const { cur } = curEntry(); setSave('busy');
  const row = { team_id: T(), week: pullWeek(), evidence: cur.evidence, learned: cur.learned, plan: cur.plan, decisions: cur.decisions, short_reason: cur.short_reason, signed_by: cur.signed_by || [] };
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
  const t = team(), ivw = wkIv(curWeek()), w = curWeek(), n = target(), h = curHyp(), ps = teamPeople();
  const memForm = (m, i) => `<tr><td><input id="mn" aria-label="Name" value="${esc(m.name)}" placeholder="Name"></td><td><input id="me" aria-label="Email" value="${esc(m.email)}" placeholder="Email"></td><td><input id="mp" aria-label="Phone" value="${esc(m.phone)}" placeholder="Phone"></td><td class="n"><button class="btn pri" data-memsave="${i}">Save</button> <button class="back" data-memcancel="1">Cancel</button></td></tr>`;
  return `<h1>${esc(t.name)}</h1>
  ${w < tStart() ? `<div class="banner"><span>The tracker opens in Week ${tStart()} (${fmtD(weekStart(tStart()))}). Until then, add your team members and write your starting hypothesis in the PULL journal.</span></div>` : ''}
  <div class="toprow">
   <div class="box"><label for="tn" style="margin-top:0">Team name</label><input id="tn" class="big" value="${esc(t.venture)}" placeholder="Name your team or venture"></div>
   <div class="box mini"><div class="k">Interviews this week</div><div class="result">${ivw.length} <span class="of">of ${n}</span></div><div class="meter"><i style="width:${Math.min(100, ivw.length / Math.max(n, 1) * 100)}%"></i></div><div class="lock">${Math.max(0, n - ivw.length)} to go${w ? ' · due Wed' : ''}</div><button class="btn pri" data-new="iv" style="width:100%;justify-content:center;margin-top:10px">+ Log interview</button></div>
  </div>
  <div class="box quote"><div class="row spread"><h3 style="margin:0">Current PULL hypothesis</h3><span class="lock">${h ? (h.week ? 'Week ' + h.week + ' entry' : 'Starting hypothesis') : ''}</span></div>${pullSent(h)}<div style="margin-top:14px"><a href="#pull" class="btn">Open journal</a></div></div>
  <section class="members"><h2 style="margin-top:0">Team members</h2><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th></th></tr></thead><tbody>${ps.map(m => memEdit === m.id ? memForm(m, m.id) : `<tr><td><b>${esc(m.name)}</b></td><td>${esc(m.email)}</td><td style="white-space:nowrap">${esc(m.phone)}</td><td class="n">${memDel === m.id ? `<span class="lock">Remove ${esc(m.name)}?</span> <button class="btn" data-memdelyes="${m.id}">Remove</button> <button class="back" data-memcancel="1">Cancel</button>` : `<button class="btn ico" data-memedit="${m.id}" title="Edit ${esc(m.name)}" aria-label="Edit ${esc(m.name)}">${IC.edit}</button> <button class="btn ico" data-memdel="${m.id}" title="Delete ${esc(m.name)}" aria-label="Delete ${esc(m.name)}">${IC.del}</button>`}</td></tr>`).join('')}${memEdit === 'new' ? memForm({ name: '', email: '', phone: '' }, 'new') : ''}</tbody></table>
  <div id="memerr"></div>
  ${memEdit === null ? '<div class="row" style="margin-top:12px"><button class="btn" data-memnew="1">+ Add member</button></div><p class="lock" style="margin:8px 0 0">Removing a member doesn’t change work already signed with their name.</p>' : ''}</section>`;
},

pull() {
  const all = teamPull(), w = pullWeek();
  const t = `<div class="tabs" role="tablist"><button role="tab" aria-selected="${tab === 'journal'}" class="${tab === 'journal' ? 'on' : ''}" data-tab="journal">Journal</button><button role="tab" aria-selected="${tab === 'timeline'}" class="${tab === 'timeline' ? 'on' : ''}" data-tab="timeline">Timeline</button></div>`;
  const head = `<h1>PULL journal</h1><p class="sub">One report each week: what your test and interviews showed, then your revised hypothesis for next week. Submit by Wednesday night. Entries lock after Thursday coaching.</p>`;
  if (tab === 'timeline') {
    if (!all.length) return head + t + '<div class="box empty">No entries yet.</div>';
    return head + t + `<div class="scroll"><table><thead><tr><th>Field</th>${all.map(p => `<th>${p.week ? 'Week ' + p.week : 'Start'}${p.submitted_at ? '' : ' (draft)'}</th>`).join('')}</tr></thead><tbody>${K.map((k, i) => `<tr><th>${F[i]}</th>${all.map((p, j) => `<td class="${j && p[k] !== all[j - 1][k] ? 'chg' : ''}">${esc(p[k])}</td>`).join('')}</tr>`).join('')}<tr><th>That week’s test</th>${all.map(p => { const e = testOf(p.week); return `<td>${e ? `<div style="margin-bottom:4px">${esc(e.name)}</div>${res(e)}` : '<span class="lock">No test</span>'}</td>`; }).join('')}</tr></tbody></table></div><p class="lock">Highlighted cells changed from the prior week. Read across: did the hypothesis change after a fail, and hold after a pass?</p>`;
  }
  const { cur: c, prev } = curEntry(), n = wkIv(w).length, tw = testOf(w), sub = !!c.submitted_at, lk = lockedFor(w), ro = lk;
  const L0 = jsteps(), num = id => L0.findIndex(x => x.id === id) + 1, hasNext = w < S.cohort.weeks, logged = teamIvs().filter(i => i.week === w);
  const prevLbl = prev ? (prev.week ? 'Week ' + prev.week : 'starting') : '';
  const card = (id, title, purpose, body) => `<section class="step" id="sec-${id}"><header><span class="num">${num(id)}</span><div><h2>${title}</h2><p class="purpose">${purpose}</p></div><span id="st-${id}"></span></header>${body}</section>`;
  const bl = (k, i) => `<span class="blank${prev && c[k] !== prev[k] ? ' chg' : ''}" data-k="${k}" data-ph="${F[i].toLowerCase()}" role="textbox" aria-label="${F[i]}" ${ro ? '' : 'contenteditable="plaintext-only"'}>${esc(lc(String(c[k] || '')))}</span>`;
  const resBox = !tw ? '<p class="lock" style="margin:0">No test was set up for this week. Instructors will see that.</p>' : `<div class="strip"><b>${esc(tw.name)}</b><br>Counts as a yes: ${esc(tw.action)} · Pass needs <b>${tw.pass} of ${tw.n}</b></div>${tw.method === 'iv' ? (o => `<div class="grid"><div><label>Target-customer interviews logged</label><input disabled value="${o.reached}"></div><div><label>Met the criterion</label><input disabled value="${o.got}"></div></div><p class="lock">Tallied from the interview log. Teams can’t edit these numbers.</p>`)(tally(tw)) : `<div class="grid"><div><label for="xr">People actually reached</label><input id="xr" type="number" min="0" value="${tw.reached ?? ''}" ${tw.closed_at || ro ? 'disabled' : ''}></div><div><label for="xg">Met the criterion</label><input id="xg" type="number" min="0" value="${tw.got ?? ''}" ${tw.closed_at || ro ? 'disabled' : ''}></div></div>`}<div id="xres" style="margin:16px 0 0"></div><label for="xsur">Results analysis</label><p class="hint" id="hxsur">What the numbers show, and anything that surprised you.</p><textarea id="xsur" aria-describedby="hxsur" ${tw.closed_at || ro ? 'disabled' : ''}>${esc(tw.surprise || '')}</textarea><p class="lock" style="margin:10px 0 0"><a href="#experiments" data-e="${tw.id}">Open the full test</a></p>`;
  const lead = !w ? '' : `<div class="band" style="margin-top:12px">Look back <span>What happened this week</span></div>
  ${card('results', 'Test results', 'Did your test pass its kill line? Enter your numbers and we mark it pass or fail.', resBox)}
  ${card('interviews', 'Interviews', `You need ${target()} interviews with your target customer every week. Counted ones link to the Interview Log.`, `<div class="row" style="margin-bottom:4px"><b>${n} of ${target()}</b> counted this week</div><div class="meter" style="margin:6px 0 14px"><i style="width:${Math.min(100, n / Math.max(target(), 1) * 100)}%"></i></div><div class="row">${logged.map(v => `<a class="tag ${counts(v) ? 'link' : 'warn'}" href="#interviews" data-i="${v.id}">${v.code}${counts(v) ? '' : ' · not counted'}</a>`).join('') || '<span class="lock">None logged yet</span>'}<a class="btn" href="#interviews" data-new="iv" style="min-height:32px;padding:3px 10px;font-size:14px">+ Log interview</a></div>${n < target() ? `<details class="plain" ${c.short_reason ? 'open' : ''}><summary>Don't have ${target()} interviews completed? Explain why not</summary><div><textarea id="psh" data-pf="short_reason" rows="2" aria-label="Why are you short this week?" ${ro ? 'disabled' : ''}>${esc(c.short_reason)}</textarea><p class="lock" style="margin:4px 0 0">You can submit short. Your reason shows on the instructor dashboard.</p></div></details>` : ''}`)}
  ${card('learned', 'What we learned', 'Pull the test and the interviews together. What changed your mind, and what did not?', `<textarea id="pw" data-pf="learned" aria-label="What we learned" ${ro ? 'disabled' : ''}>${esc(c.learned)}</textarea><p class="hint" style="margin:6px 0 0">Say what you dropped as well as what you added.</p>`)}
  <div class="band">Look ahead <span>What you will do next</span></div>`;
  const label = w ? `Week ${w} report` : 'Starting hypothesis';
  return head + t + `<div class="mbar" id="mbar"></div><div class="two"><div>
  <div class="row spread" style="margin-bottom:6px"><h2 style="margin:0;font-size:22px">${label}</h2><div class="row"><span id="svst">${savedLbl()}</span>${sub ? '<span class="tag ok">Submitted</span>' : lk ? '<span class="tag bad">Locked</span>' : w ? `<span class="tag warn">Due Wed ${fmtD(weekDue(w))}</span>` : ''}</div></div>
  ${lk ? '<div class="err">This week is locked after Thursday coaching. Ask your instructor if something needs fixing.</div>' : ''}
  ${lead}
  ${card('hyp', w ? `Revised hypothesis to test in Week ${w + 1}` : 'Starting hypothesis', `Read it as one sentence. Click any highlighted part to edit it.${prev ? ` It starts as your ${prevLbl} hypothesis.` : ''}`, `<p class="sentence">We believe that ${bl('who', 0)} need to ${bl('project', 1)} because ${bl('unavoidable', 2)}. Their current options are ${bl('looking', 3)} but those options are lacking because ${bl('lacking', 4)}.</p><div class="help" id="bhelp" aria-live="polite"><span class="lock">Click a highlighted part to see guidance for it.</span></div><p class="lock" id="chgsum" style="margin:10px 0 0"></p>`)}
  ${card('plan', `Next week's plan`, `Who you'll interview and the test you'll propose. You'll set the test up after Thursday coaching.`, `<label for="ppl" style="margin-top:0">Plan for Week ${w + 1}</label><p class="hint" id="hppl">Who do you plan to interview, and what do you plan to test? Why?</p><textarea id="ppl" data-pf="plan" aria-describedby="hppl" ${ro ? 'disabled' : ''}>${esc(c.plan)}</textarea><label for="pd">Other decisions</label><p class="hint" id="hpd">Team, process or scope choices that aren't part of the hypothesis.</p><textarea id="pd" data-pf="decisions" aria-describedby="hpd" ${ro ? 'disabled' : ''}>${esc(c.decisions)}</textarea>`)}
  ${card('sign', 'Sign and submit', 'Check everyone who worked on this report. The team shares one login, so this is how instructors see who did what.', `${signBox('pby', c.signed_by, ro)}${sub ? `<p style="margin:16px 0 0"><span class="tag ok">Submitted ${fmtD(new Date(c.submitted_at))} · you can edit until Thursday coaching</span></p>` : ro ? '' : `<div style="margin-top:18px"><button class="btn pri" data-submit="1" style="width:100%;justify-content:center">Submit ${w ? 'Week ' + w + ' report' : 'starting hypothesis'}</button><div id="suberr2"></div></div>`}`)}
  </div>
  <aside class="sticky" id="rail"><div class="box"><h3>Your report</h3><div id="railnav"></div>${sub || ro ? '' : `<div id="left" class="lock" style="margin:10px 0 0"></div><button class="btn pri" data-submit="1" style="width:100%;justify-content:center;margin-top:12px">Submit ${w ? 'Week ' + w + ' report' : 'starting hypothesis'}</button><div id="suberr"></div>`}</div></aside></div>
  <h2>Earlier weeks</h2>${all.filter(p => p.week < w).reverse().map(p => `<details><summary><b>${p.week ? 'Week ' + p.week + ' entry' : 'Starting hypothesis'}</b><span class="row" style="gap:6px">${testOf(p.week) ? res(testOf(p.week)) : ''}<span class="tag">${p.submitted_at ? 'Submitted' : 'Not submitted'}</span></span></summary><div>${(e => e ? `<div class="box" style="margin:0 0 14px"><div class="row spread"><div><div class="k">Week ${e.week} test · ${e.method === 'iv' ? 'Interviews' : 'Practical'}</div><b>${esc(e.name)}</b></div>${res(e)}</div><p class="lock" style="margin:6px 0 0">Kill line: ${e.pass} of ${e.n} (${esc(lc(e.action))}). <a href="#experiments" data-e="${e.id}">Open test</a></p>${e.surprise ? `<p style="margin:8px 0 0"><b>Results analysis:</b> ${esc(e.surprise)}</p>` : ''}</div>` : '')(testOf(p.week))}${pullDl(p)}${p.learned ? `<p><b>What we learned:</b> ${esc(p.learned)}</p>` : ''}${p.plan ? `<p><b>Plan for next week:</b> ${esc(p.plan)}</p>` : ''}${p.decisions ? `<p><b>Decisions:</b> ${esc(p.decisions)}</p>` : ''}${p.short_reason ? `<p><b>Short on interviews because:</b> ${esc(p.short_reason)}</p>` : ''}${p.signed_by?.length ? `<p class="lock">Written by ${esc(p.signed_by.join(', '))}</p>` : ''}</div></details>`).join('') || '<p class="lock">Earlier entries will appear here.</p>'}`;
},

interviews() {
  if (ivSel !== null) return ivDetail();
  const w = curWeek(), list = teamIvs();
  return `<div class="row spread"><div><h1>Interview Log</h1><p class="sub">${list.length} logged · ${wkIv(w).length} of ${target()} counted this week</p></div><button class="btn pri" data-new="iv">+ Log interview</button></div>
  ${list.length ? `<table class="stack"><thead><tr><th>ID</th><th>Date</th><th>Interviewee</th><th>Conducted by</th><th>Week</th><th>Target match</th><th>Counts toward ${target()}</th><th>Test criterion</th><th>PULL scorecard</th></tr></thead><tbody>${list.map(v => `<tr class="click" data-i="${v.id}" tabindex="0"><td>${v.code}</td><td>${v.held_on ? fmtD(new Date(v.held_on + 'T00:00:00')) : '—'}</td><td>${esc(v.interviewee)}</td><td>${esc(v.conducted_by)}</td><td>${v.week}</td><td>${v.target_match || '—'}</td><td>${counts(v) ? '<span class="tag ok">Yes</span>' : `<span class="tag warn">No</span><div class="lock">${whyNot(v)}</div>`}</td><td>${v.criterion === 1 ? '<span class="tag ok">Meets it</span>' : v.criterion === 0 ? '<span class="tag">Doesn\'t</span>' : '<span class="lock">n/a</span>'}</td><td style="white-space:nowrap">${dots(v.scores)}</td></tr>`).join('')}</tbody></table>` : '<div class="box empty">No interviews yet. Log your first one.</div>'}
  <p class="lock" style="margin-top:10px">Scorecard dots, in order: Project, Unavoidable, Looking, Lacking. <span class="dot"></span>confirmed <span class="dot bad"></span>contradicted <span class="dot idle"></span>didn’t come up. Test criterion is n/a in practical-test weeks. An interview counts toward the weekly ${target()} when it’s with the target customer, all four scorecard elements are marked, and every confirmed or contradicted element has a quote.</p>`;
},

experiments() {
  if (exSel !== null) return exDetail();
  const w = curWeek(), list = teamTests(), next = !testOf(w) && w >= 1 && !lockedFor(w) ? w : (w + 1 <= S.cohort.weeks && !testOf(w + 1) ? w + 1 : null);
  return `<div class="row spread hdrrow"><div><h1>Weekly tests</h1><p class="sub">One test every week. Set it up Thursday right after coaching and finish it by Wednesday. You report its results in your PULL journal. Shorter tests are fine.</p></div><div class="hdract">${next ? `<button class="btn pri" data-new="ex" data-wk="${next}">+ Set up Week ${next} test</button>` : ''}</div></div>
    ${list.length ? `<table class="stack"><thead><tr><th>Week</th><th>Test</th><th>Method</th><th>Tests</th><th>Kill line</th><th>Result</th></tr></thead><tbody>${list.map(e => `<tr class="click" data-e="${e.id}" tabindex="0"><td>${e.week}</td><td>${esc(e.name)}</td><td>${e.method === 'iv' ? 'Interviews' : 'Practical'}</td><td>${esc(e.element)}</td><td>${e.pass} of ${e.n}</td><td>${res(e)}</td></tr>`).join('')}</tbody></table>` : '<div class="box empty">No tests yet.</div>'}`;
},


math() {
  const d = ueCur ?? (ueCur = ueStart()), c = ueCalc(d);
  return `<h1>Unit economics calculator</h1><p class="sub">Enter your numbers and the results update as you type. Try different prices, costs and conversion rates to see what has to be true for the business to work.</p>
  <div class="two"><div class="box ue">${UE.map(([k, l, u, h]) => `<label for="ue_${k}">${l}${u === '$' ? ' ($)' : u === '%' ? ' (%)' : ''}</label><p class="hint" id="hue_${k}">${h}</p><input id="ue_${k}" type="number" inputmode="decimal" step="any" min="0" data-ue="${k}" value="${d[k]}" aria-describedby="hue_${k}">`).join('')}</div>
  <aside class="sticky"><div class="box quote"><h3>LTV : CAC</h3><div class="result" id="ueR">${c.ratio.toFixed(1)}×</div><p class="lock" id="ueRn" style="margin-bottom:0">${ratioNote(c)}</p></div>
  <div class="box"><div class="outs" id="ueOut">${ueOut(c)}</div></div></aside></div>`;
},

dashboard() {
  S.viewTeam = null; nav();
  const w = curWeek(), n = target();
  const rows = S.teams.map(t => {
    const P = S.pull.filter(p => p.team_id === t.id).sort((a, b) => a.week - b.week), e = P.find(p => p.week === w);
    const ivn = S.ivs.filter(i => i.team_id === t.id && i.week === w && counts(i)).length;
    const tests = S.tests.filter(x => x.team_id === t.id), tw = tests.find(x => x.week === w);
    let same = 0; for (let i = P.length - 1; i > 0 && K.every(k => P[i][k] === P[i - 1][k]); i--) same++;
    const past = Array.from({ length: Math.max(0, w - 1) }, (_, i) => tests.find(x => x.week === i + 1)).map(x => x ? res(x) : '<span class="tag">\u2014</span>');
    const why = [w && !e?.submitted_at && ['bad', e ? 'PULL entry not submitted' : 'No PULL entry'], w && !tw && ['bad', 'Test not set up'], w && ivn < n && ['warn', `${ivn} of ${n} interviews`], e?.short_reason && ['warn', 'Short reason given'], same >= 3 && ['warn', `No hypothesis change in ${same} weeks`]].filter(Boolean);
    return { t, e, ivn, tw, past, why, members: S.members.filter(m => m.team_id === t.id).length };
  }).sort((a, b) => b.why.filter(x => x[0] === 'bad').length - a.why.filter(x => x[0] === 'bad').length || b.why.length - a.why.length || a.t.name.localeCompare(b.t.name));
  const need = rows.filter(r => r.why.length).length;
  if (!S.teams.length) return `<h1>All teams</h1><div class="box empty">No teams yet. <a href="#roster">Create team logins</a> to set them up.</div>`;
  return `<h1>All teams · ${w ? 'Week ' + w : 'Before Week 1'}</h1><p class="sub">Entries due Wednesday night, before Thursday coaching. <b>${need} of ${rows.length} teams need attention.</b> Click a team to open its pages.</p>
  <table class="stack"><thead><tr><th>Team</th><th>Needs attention</th><th class="n">Interviews</th><th>Week ${w} test</th><th>Earlier tests</th></tr></thead><tbody>${rows.map(r => {
    const tr = r.tw ? res(r.tw) : '<span class="tag bad">Not set up</span>';
    return `<tr class="click" data-team="${r.t.id}" tabindex="0"><td style="white-space:nowrap"><b>${esc(r.t.name)}</b><div class="lock">${r.members} member${r.members === 1 ? '' : 's'} · ${r.e?.submitted_at ? 'Entry submitted' : 'No entry yet'}</div></td><td><div class="why">${r.why.length ? r.why.map(([c, x]) => `<span class="tag ${c}">${x}</span>`).join('') : '<span class="tag ok">On track</span>'}</div></td><td class="n">${r.ivn} / ${n}</td><td>${w ? tr : '—'}</td><td>${r.past.length ? r.past.join(' ') : '<span class="lock">—</span>'}</td></tr>`;
  }).join('')}</tbody></table>`;
},

roster() {
  S.viewTeam = null; nav();
  const logins = S.members.filter(m => m.role === 'student').sort((a, b) => a.email.localeCompare(b.email, undefined, { numeric: true })), ins = S.members.filter(m => m.role === 'instructor');
  const uname = e => e.replace(/@example\.com$/, '');
  return `<h1>Team logins</h1><p class="sub">Each team shares one login. Members sign their work by name inside the tracker, so there are no individual accounts.</p>
  <div class="box"><h3>Create team logins</h3><p class="hint">Creates Team 1 to Team N with usernames team-1, team-2 and so on. Each gets a temporary password, shown once. Teams that already have a login are skipped.</p>
  <div class="row"><input id="tcount" type="number" min="1" max="40" value="8" style="width:6em" aria-label="Number of teams"><button class="btn pri" data-mklogins="1">Create team logins</button></div></div>
  ${rosterOut ? `<div class="box" style="border-color:var(--navy)"><div class="row spread"><h3 style="margin:0">Logins to send</h3><div class="row"><button class="btn" data-copyroster="1">Copy all</button><button class="btn" data-dlroster="1">Download CSV</button></div></div><p class="hint" style="margin-top:8px">Temporary passwords are shown only now. Each team picks its own at first sign-in. Site address: <span class="mono">${esc(location.origin + location.pathname)}</span></p>
   <table class="stack"><thead><tr><th>Username</th><th>Team</th><th>Result</th><th>Temporary password</th></tr></thead><tbody>${rosterOut.map(r => `<tr><td>${esc(r.username || r.email)}</td><td>${esc(r.team || (r.role === 'instructor' ? 'Instructor' : ''))}</td><td>${r.status === 'created' ? '<span class="tag ok">Created</span>' : r.status === 'exists' ? '<span class="tag">Already exists</span>' : r.status === 'reset' ? '<span class="tag warn">Password reset</span>' : `<span class="tag bad">Error</span><div class="lock">${esc(r.error)}</div>`}</td><td class="mono">${esc(r.password || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <h2>Teams</h2>${logins.length ? `<table class="stack"><thead><tr><th>Username</th><th>Team</th><th>Status</th><th>Actions</th></tr></thead><tbody>${logins.map(m => `<tr><td class="mono">${esc(uname(m.email))}</td><td>${esc(S.teams.find(x => x.id === m.team_id)?.name || '—')}</td><td>${m.must_change_password ? '<span class="tag warn">Hasn’t signed in yet</span>' : '<span class="tag ok">Active</span>'}</td><td><div class="row" style="gap:6px"><button class="btn" data-reset="${m.user_id}">Set new password</button><button class="btn danger" data-remove="${m.user_id}">Remove</button></div></td></tr>`).join('')}</tbody></table>` : '<p class="lock">No team logins yet.</p>'}
  <h2>Instructors</h2><div class="box"><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Actions</th></tr></thead><tbody>${ins.map(m => `<tr><td>${esc(m.name || '—')}</td><td>${esc(m.email)}</td><td>${m.user_id === S.me.user_id ? '<span class="lock">You</span>' : `<div class="row" style="gap:6px"><button class="btn" data-reset="${m.user_id}">Reset password</button><button class="btn danger" data-remove="${m.user_id}">Remove</button></div>`}</td></tr>`).join('')}</tbody></table>
  <h3 style="margin-top:18px">Add an instructor</h3><div class="grid"><div><label for="ie">Email</label><input id="ie" type="email"></div><div><label for="iname">Name</label><input id="iname"></div></div>
  <div class="row" style="margin-top:12px"><button class="btn" data-addins="1">Add instructor</button><span class="lock">Instructors see every team and can manage logins.</span></div></div>`;
},

settings() {
  S.viewTeam = null; nav(); const c = S.cohort;
  return `<h1>Course settings</h1><p class="sub">Dates drive the week counter, due dates and when entries lock. Weeks count from class week 1; the tracker runs from the first to the last tracked week.</p>
  <div class="box"><div class="grid"><div><label for="cn">Course name</label><input id="cn" value="${esc(c.name)}"></div>
  <div><label for="cs">Week 1 starts (a Thursday)</label><input id="cs" type="date" value="${esc(c.start_date)}"><p class="hint" id="csh" style="margin-top:4px"></p></div>
  <div><label for="ct">First tracked week</label><input id="ct" type="number" min="1" max="20" value="${c.tracker_start_week || 3}"></div><div><label for="cw">Last tracked week</label><input id="cw" type="number" min="1" max="20" value="${c.weeks}"></div>
  <div><label for="ci">Target interviews per week</label><input id="ci" type="number" min="0" value="${c.interviews_per_week}"></div></div>
  <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn pri" data-savecohort="1">Save</button></div></div>
  <div class="box"><h3>How the calendar works</h3><p style="margin:0">Each week runs Thursday to Wednesday. Tests launch Thursday after coaching and close by Wednesday. The PULL entry is due Wednesday at 11:59pm. Students can keep editing a week until the end of the following Thursday, then it locks for them. Instructors can always edit.</p></div>`;
},
};

// ---------- detail screens ----------
let ivFull = null;
function ivDetail() {
  const isNew = ivSel === 'new', w = curWeek();
  const v = isNew ? (ivFull ||= { id: null, code: 'New', week: w, held_on: new Date().toISOString().slice(0, 10), interviewee: '', location: '', conducted_by: '', hyp: null, target_match: null, scores: ['', '', '', ''], quotes: ['', '', '', ''], criterion: null, criterion_quote: '', transcript: '', surprises: '', notes: '' }) : ivFull;
  if (!v) return '<p class="lock">Loading…</p>';
  const lk = lockedFor(v.week), dis = lk ? 'disabled' : '';
  const hyp = isNew ? curHyp() : v.hyp, hlabel = isNew ? 'The hypothesis you’re testing now' : 'The hypothesis when this interview was logged', hfrom = !isNew && v.hyp ? `<p class="lock" style="margin:8px 0 0">From your ${v.hyp.week ? 'Week ' + v.hyp.week : 'starting'} entry</p>` : '';
  const te = testOf(v.week);
  const tbox = te && te.method === 'iv' ? `<h2>Week ${v.week} test</h2><div class="box"><p style="margin-top:0"><b>Criterion:</b> ${esc(te.action)}</p><div class="seg"><label><input type="radio" name="crit" value="1" ${v.criterion === 1 ? 'checked' : ''} ${dis}><span>Meets it</span></label><label><input type="radio" name="crit" value="0" ${v.criterion === 0 ? 'checked' : ''} ${dis}><span>Doesn’t</span></label></div><input id="ivcq" style="margin-top:8px" placeholder="Quote that shows it (required)" value="${esc(v.criterion_quote)}" ${dis}><p class="lock">This tallies into the Week ${v.week} test automatically.</p></div>`
    : `<div class="box" style="margin-top:18px">${te ? `<b>Week ${v.week} is a practical-test week.</b> This interview counts toward your ${target()} for the week, but isn’t scored against the test.` : `<b>No test set up for Week ${v.week} yet.</b> If it’s an interview test, come back and mark the criterion once it’s set up.`}</div>`;
  const weeks = Array.from({ length: S.cohort.weeks + 1 }, (_, i) => i).filter(i => isIns() || !lockedFor(i) || i === v.week);
  return `<button class="back" data-back="iv">← All interviews</button><h1>${esc(v.code)}${isNew ? ' interview' : ''}</h1><p class="sub">Week ${v.week} interview${lk ? ' · locked' : ''}</p>
  ${hyp ? `<div class="box quote"><div class="k">${hlabel}</div>${pullSent(hyp)}${hfrom}</div>` : ''}
  <div class="grid"><div><label for="ivwho">Interviewee (role, company)</label><input id="ivwho" value="${esc(v.interviewee)}" ${dis}></div><div><label for="ivdate">Date</label><input id="ivdate" type="date" value="${esc(v.held_on || '')}" ${dis}></div><div><label for="ivwk">Counts in week</label><select id="ivwk" ${dis}>${weeks.map(i => `<option value="${i}" ${i === v.week ? 'selected' : ''}>${i ? 'Week ' + i : 'Before Week 1'}</option>`).join('')}</select></div><div><label for="ivwhere">Where</label><input id="ivwhere" value="${esc(v.location)}" ${dis}></div><div><label>Conducted by</label>${teamPeople().length ? signBox('ivby', v.conducted_by, lk) : `<input id="ivby" value="${esc(v.conducted_by)}" ${dis}>`}</div><div><label for="ivmatch">Matches the target customer?</label><select id="ivmatch" ${dis}><option value="" ${!v.target_match ? 'selected' : ''}>Choose…</option><option ${v.target_match === 'Yes' ? 'selected' : ''}>Yes</option><option ${v.target_match === 'No' ? 'selected' : ''}>No</option></select></div></div>
  ${tbox}
  <label for="ivtr">Transcript</label><textarea id="ivtr" rows="6" placeholder="Paste transcript" ${dis}>${esc(v.transcript)}</textarea>
  <h2>PULL scorecard</h2><p class="hint">Mark all four. Confirmed and contradicted each need a quote from the transcript.</p><div class="box">${SCN.map((f, j) => `<div class="sc"><b>${f}</b><div><div class="seg">${[['c', 'Confirmed'], ['x', 'Contradicted'], ['n', "Didn't come up"]].map(([k, t]) => `<label><input type="radio" name="s${j}" value="${k}" ${v.scores[j] === k ? 'checked' : ''} ${dis}><span>${t}</span></label>`).join('')}</div><input id="q${j}" style="margin-top:8px" placeholder="Supporting quote (required if confirmed or contradicted)" value="${esc(v.quotes[j])}" ${dis}></div></div>`).join('')}</div>
  <label for="ivsur">Surprises: anything outside the current hypothesis</label><textarea id="ivsur" ${dis}>${esc(v.surprises)}</textarea>
  <label for="ivnotes">Other notes</label><textarea id="ivnotes" ${dis}>${esc(v.notes)}</textarea>
  ${lk ? '' : `<div class="row" style="margin-top:14px"><button class="btn pri" data-saveiv="1">Save interview</button>${isNew ? '' : '<button class="btn danger" data-deliv="1">Delete</button>'}<span class="lock">Saves even if incomplete. The log shows whether it counts toward your ${target()}.</span></div>`}`;
}

let newEx = null, exWork = null;
const setupOpen = e => !isIns() && Date.now() < weekStart(e.week).getTime() + 17 * 36e5;
function exDetail() {
  const isNew = exSel === 'new', saved = isNew ? null : teamTests().find(x => x.id === exSel);
  if (!isNew && !saved) return '<p class="lock">Not found.</p>';
  const editable = isNew || (setupOpen(saved) && !saved.closed_at);
  const e = isNew ? newEx : editable ? (exWork ||= structuredClone(saved)) : saved, dis = editable ? '' : 'disabled';
  const method = `<label for="xM">Method</label><select id="xM" ${dis}><option value="iv" ${e.method === 'iv' ? 'selected' : ''}>Discovery interviews</option><option value="prac" ${e.method === 'prac' ? 'selected' : ''}>Practical test</option></select>
  ${e.method === 'prac' ? `<label for="xKind">Type of practical test</label><select id="xKind" ${dis}>${KINDS.map(k => `<option ${k === e.kind ? 'selected' : ''}>${k}</option>`).join('')}</select>
  <label for="xd">How the test works</label><p class="hint" id="hxd">What you’ll build or offer, exactly what people see (including any price), how you’ll reach them, and the dates it runs. Someone outside the team should be able to rerun it from this description.</p><textarea id="xd" aria-describedby="hxd" rows="4" ${dis}>${esc(e.design)}</textarea>`
    : `<label for="xd">Who you’ll interview and how you’ll ask</label><textarea id="xd" rows="3" ${dis}>${esc(e.design)}</textarea>`}`;
  const kill = e.method === 'iv' ? `<h3 class="subh">Kill line</h3><label for="xAct">What counts as a yes</label><input id="xAct" ${dis} value="${esc(e.action)}"><div class="grid"><div><label for="xN">Target-customer interviews (5 minimum)</label><input id="xN" type="number" min="5" ${dis} value="${esc(e.n)}"></div><div><label for="xPass">Minimum yeses to pass</label><input id="xPass" type="number" min="1" ${dis} value="${esc(e.pass)}"></div></div>`
    : `<h3 class="subh">Kill line</h3><div class="grid"><div><label for="xAct">What counts as a yes</label><input id="xAct" ${dis} value="${esc(e.action)}"></div><div><label for="xN">People you plan to reach</label><input id="xN" type="number" min="1" ${dis} value="${esc(e.n)}"></div><div><label for="xPass">Minimum to pass</label><input id="xPass" type="number" min="1" ${dis} value="${esc(e.pass)}"></div></div>`;
  const setup = `<div class="box"><div class="row spread"><h2 style="margin:0">Setup</h2><span class="lock">${editable ? (isNew ? 'Editable until Thursday 5pm' : 'Editable until Thursday 5pm') : 'Locked'}</span></div>
  <div class="grid"><div><label for="xName">Test name</label><input id="xName" ${dis} value="${esc(e.name)}"></div><div><label for="xEl">PULL element tested</label><select id="xEl" ${dis}>${F.map(x => `<option ${x === e.element ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
  ${method}<label for="xPred">Prediction</label><input id="xPred" ${dis} value="${esc(e.prediction)}">${kill}
  <h3 class="subh">Set up by</h3>${signBox('xby', e.set_up_by, !editable)}
  ${editable ? `<div id="xerr"></div><div class="row" style="margin-top:14px"><button class="btn pri" data-saveex="1">${isNew ? 'Save setup' : 'Save changes'}</button><span class="lock">The test locks at 5pm on the Thursday it launches. Your instructor can fix mistakes after that.</span></div>` : ''}</div>`;
  const top = `<button class="back" data-back="ex">← All tests</button>`;
  if (isNew) return top + `<h1>Set up Week ${e.week} test</h1><p class="sub">Launches Thursday ${fmtD(weekStart(e.week))}, right after coaching. Must end by Wednesday ${fmtD(weekDue(e.week))}.</p>` + setup;
  const o = outcome(saved), head = `<h1>Week ${saved.week}: ${esc(saved.name)}</h1><p class="sub">${saved.method === 'iv' ? 'Interview test' : 'Practical test' + (saved.kind ? ' · ' + esc(saved.kind) : '')}</p>`;
  const result = saved.closed_at ? `<div class="box"><div class="row spread"><h2 style="margin:0">Results</h2>${res(saved)}</div>${resHtml(saved)}${saved.surprise ? `<p style="margin:14px 0 0"><b>Results analysis:</b> ${esc(saved.surprise)}</p>` : ''}${saved.closed_by?.length ? `<p class="lock" style="margin:8px 0 0">Reported by ${esc(saved.closed_by.join(', '))} · ${fmtD(new Date(saved.closed_at))}</p>` : ''}</div>`
    : launched(saved.week) ? `<div class="box quote"><b>Running now.</b> ${saved.method === 'iv' ? `Interviews logged in Week ${saved.week} are scored against the criterion and tallied automatically (${o.got} of ${o.reached} so far).` : ''} Report the results in your PULL journal by Wednesday ${fmtD(weekDue(saved.week))}.<div style="margin-top:12px"><button class="btn pri" data-goreport="1">Report results</button></div></div>` : '';
  return top + head + setup + result;
}
function calc() {
  const o = $('xres'); if (!o || exSel === 'new') return; const e = teamTests().find(x => x.id === exSel); if (!e) return;
  let r, g;
  if (e.method === 'iv') ({ reached: r, got: g } = tally(e));
  else { if ($('xr').value === '' || $('xg').value === '') { o.innerHTML = '<p class="lock">Enter results to see pass or fail against the kill line.</p>'; return; } r = +$('xr').value; g = +$('xg').value; }
  const ok = g >= e.pass;
  o.innerHTML = `<div class="result">${ok ? 'Pass' : 'Fail'} · ${g} of ${r}</div><div class="meter"><i style="width:${Math.min(100, g / e.n * 100)}%"></i><b style="left:${Math.min(100, e.pass / e.n * 100)}%"></b></div><p class="lock">Kill line: ${e.pass} of ${e.n}. Marked automatically.${e.method === 'prac' && r < e.n ? ` Reached ${r} of ${e.n} planned.` : ''}</p>`;
}
function ueOut(c) { return [['Contribution per sale', usd(c.contrib), Math.round(c.margin * 100) + '% margin'], ['Customer lifetime value', usd(c.ltv), 'contribution × purchases × years'], ['Cost to acquire a customer', usd(c.cac), 'reach cost ÷ share who buy'], ['Payback', c.payback ? c.payback.toFixed(1) + ' months' : '—', 'months of contribution to earn back acquisition cost']].map(([a, b, d]) => `<div><div class="lock">${a}</div><div class="v">${b}</div><div class="lock">${d}</div></div>`).join(''); }

// ---------- per-view hooks ----------
let ueCur = null;
const after = {
  experiments: calc,
  pull: updStatus,
  settings() { const h = () => { const v = $('cs').value; const d = v && new Date(v + 'T00:00:00'); $('csh').textContent = d ? (d.getDay() === 4 ? 'Thursday ✓' : `That’s a ${d.toLocaleDateString('en-US', { weekday: 'long' })}. Weeks are meant to start on Thursday.`) : ''; }; $('cs').oninput = h; h(); },
};

// ---------- saving ----------
async function saveIv() {
  const g = id => $(id), isNew = ivSel === 'new';
  const row = {
    week: +g('ivwk').value, held_on: g('ivdate').value || null, interviewee: g('ivwho').value.trim() || 'Unnamed interviewee', location: g('ivwhere').value, conducted_by: g('ivby') ? g('ivby').value : signed$('ivby').join(', '),
    target_match: g('ivmatch').value || null, scores: [0, 1, 2, 3].map(j => document.querySelector(`input[name=s${j}]:checked`)?.value || ''), quotes: [0, 1, 2, 3].map(j => g('q' + j).value),
    surprises: g('ivsur').value, notes: g('ivnotes').value, transcript: g('ivtr').value,
  };
  const cr = document.querySelector('input[name=crit]:checked'); row.criterion = cr ? +cr.value : (isNew ? null : ivFull.criterion); if (g('ivcq')) row.criterion_quote = g('ivcq').value;
  try {
    if (isNew) await q(sb.from('interviews').insert({ ...row, team_id: T(), code: 'new', hyp: (h => h ? { week: h.week, ...Object.fromEntries(K.map(k => [k, h[k]])) } : null)(curHyp()) }));
    else await q(sb.from('interviews').update(row).eq('id', ivSel));
    await reload('interviews'); ivSel = null; ivFull = null; toast('Interview saved'); render();
  } catch (e) { fail(e); }
}
async function saveEx() {
  const g = id => $(id), v = id => (g(id)?.value || '').trim(), isNew = exSel === 'new';
  const miss = [['xName', 'test name'], ['xd', 'how the test works'], ['xPred', 'prediction'], ['xAct', 'what counts as a yes'], ['xN', 'how many people'], ['xPass', 'minimum to pass']].filter(([id]) => !v(id)).map(x => x[1]);
  const m = g('xM').value; if (m === 'iv' && v('xN') && +v('xN') < 5) miss.push('at least 5 interviews');
  if (v('xN') && v('xPass') && +v('xPass') > +v('xN')) miss.push('a minimum no bigger than the total');
  const by = signed$('xby'); if (teamPeople().length && !by.length) miss.push('who set it up');
  if (miss.length) { g('xerr').innerHTML = `<div class="err"><b>Still needed:</b> ${miss.join(', ')}.</div>`; return; }
  const row = { method: m, kind: m === 'prac' ? g('xKind').value : '', name: v('xName'), element: g('xEl').value, design: v('xd'), prediction: v('xPred'), action: v('xAct'), n: +v('xN'), pass: +v('xPass'), set_up_by: by };
  try {
    if (isNew) await q(sb.from('tests').insert({ ...row, team_id: T(), week: newEx.week })); else await q(sb.from('tests').update(row).eq('id', exSel));
    await reload('tests'); newEx = null; exWork = null; exSel = null; toast('Test saved'); render();
  } catch (e) { fail(e); }
}
// ---------- events ----------
M.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-tab],[data-i],[data-e],[data-new],[data-back],[data-saveiv],[data-deliv],[data-saveex],[data-closeex],[data-submit],[data-revert],[data-ev],[data-team],[data-saveteam],[data-mklogins],[data-copyroster],[data-dlroster],[data-reset],[data-remove],[data-addins],[data-savecohort],[data-goreport],[data-jump],[data-resetall],[data-memedit],[data-memdel],[data-memdelyes],[data-memnew],[data-memsave],[data-memcancel]');
  if (!t) return; const d = t.dataset;
  if (d.saveiv) return saveIv();
  if (d.deliv) { if (!confirm('Delete this interview?')) return; try { await q(sb.from('interviews').delete().eq('id', ivSel)); await reload('interviews'); ivSel = null; ivFull = null; render(); } catch (e) { fail(e); } return; }
  if (d.saveex) return saveEx();
  if (d.submit) return submitReport();
  if (d.jump) { ev.preventDefault(); $(d.jump)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return; }
  if (d.resetall) { const { prev } = curEntry(); K.forEach(k => { editPull(k, prev[k]); const el = document.querySelector(`.blank[data-k="${k}"]`); if (el) { el.textContent = lc(String(prev[k] || '')); el.classList.remove('chg'); } }); if ($('bhelp')) $('bhelp').innerHTML = '<span class="lock">Reset to the earlier hypothesis.</span>'; updStatus(); return; }
  if (d.revert) { const { prev } = curEntry(), k = d.revert, el = document.querySelector(`.blank[data-k="${k}"]`); editPull(k, prev[k]); if (el) { el.textContent = lc(String(prev[k] || '')); el.classList.remove('chg'); } helpFor(k); updStatus(); return; }
  if (d.tab) { tab = d.tab; render(); return; }
  if (d.team) { S.viewTeam = d.team; ueCur = null; location.hash = 'home'; render(); return; }
  if (d.i) { ev.preventDefault(); ivSel = d.i; ivFull = null; if (location.hash !== '#interviews') history.replaceState(null, '', '#interviews'); render(); try { ivFull = await q(sb.from('interviews').select('*').eq('id', d.i).single()); render(); } catch (e) { fail(e, 'Couldn’t load'); } return; }
  if (d.e) { ev.preventDefault(); exSel = d.e; exWork = null; if (location.hash !== '#experiments') history.replaceState(null, '', '#experiments'); render(); return; }
  if (d.new === 'iv') { ev.preventDefault(); ivSel = 'new'; ivFull = null; if (location.hash !== '#interviews') history.replaceState(null, '', '#interviews'); render(); return; }
  if (d.new === 'ex') { exSel = 'new'; newEx = { week: +d.wk, method: 'iv', kind: '', name: '', element: 'Target customer', design: '', prediction: '', action: '', n: '', pass: '', measures: [], set_up_by: [] }; render(); return; }
  if (d.back) { ivSel = null; exSel = null; ivFull = null; exWork = null; newEx = null; render(); return; }
  if (d.goreport) { tab = 'journal'; location.hash = 'pull'; return; }
  if (d.memedit !== undefined) { memEdit = d.memedit; memDel = null; render(); return; }
  if (d.memdel !== undefined) { memDel = d.memdel; render(); return; }
  if (d.memnew) { memEdit = 'new'; render(); return; }
  if (d.memcancel) { memEdit = null; memDel = null; render(); return; }
  if (d.memdelyes !== undefined) { try { await q(sb.from('team_people').delete().eq('id', d.memdelyes)); await reload('team_people'); memDel = null; render(); } catch (e) { fail(e); } return; }
  if (d.memsave !== undefined) {
    const n = $('mn').value.trim(); if (!n) { $('memerr').innerHTML = '<div class="err">Enter a name.</div>'; return; }
    if (teamPeople().some(m => m.name.toLowerCase() === n.toLowerCase() && m.id !== d.memsave)) { $('memerr').innerHTML = '<div class="err">Another member already has that name.</div>'; return; }
    const row = { name: n, email: $('me').value.trim(), phone: $('mp').value.trim() };
    try { if (d.memsave === 'new') await q(sb.from('team_people').insert({ ...row, team_id: T() })); else await q(sb.from('team_people').update(row).eq('id', d.memsave)); await reload('team_people'); memEdit = null; render(); } catch (e) { fail(e); } return;
  }
  if (d.mklogins) {
    const count = +$('tcount').value || 0; if (count < 1) return toast('Enter how many teams', true);
    t.disabled = true; t.textContent = 'Creating…';
    try { const { data, error } = await sb.functions.invoke('admin', { body: { action: 'create_team_logins', count } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); rosterOut = data.results; await Promise.all([reload('teams'), reload('members')]); render(); }
    catch (e) { fail(e, 'Logins not created'); t.disabled = false; t.textContent = 'Create team logins'; } return;
  }
  if (d.addins) {
    const email = $('ie').value.trim(); if (!email) return toast('Enter an email', true);
    try { const { data, error } = await sb.functions.invoke('admin', { body: { action: 'load_roster', rows: [{ email, name: $('iname').value.trim(), role: 'instructor' }] } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); rosterOut = data.results; await reload('members'); render(); }
    catch (e) { fail(e, 'Not added'); } return;
  }
  if (d.copyroster || d.dlroster) {
    const site = location.origin + location.pathname, lines = rosterOut.filter(r => r.password);
    if (d.copyroster) { await navigator.clipboard.writeText(lines.map(r => `${r.team || r.name || r.email}: sign in at ${site} with username ${r.username || r.email} and temporary password ${r.password}`).join('\n')); toast('Copied'); }
    else { const csv = 'username,team,temporary_password,site\n' + lines.map(r => [r.username || r.email, r.team || r.name, r.password, site].map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'logins.csv'; a.click(); }
    return;
  }
  if (d.reset) {
    const m = S.members.find(x => x.user_id === d.reset); if (!confirm(`Reset the password for ${m.name || m.email}? Their current password stops working.`)) return;
    try { const { data, error } = await sb.functions.invoke('admin', { body: { action: 'reset_password', user_id: d.reset } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); rosterOut = [{ username: data.email.replace(/@example\.com$/, ''), email: data.email, name: m.name, team: S.teams.find(x => x.id === m.team_id)?.name, status: 'reset', password: data.password }]; await reload('members'); render(); }
    catch (e) { fail(e, 'Not reset'); } return;
  }
  if (d.remove) {
    const m = S.members.find(x => x.user_id === d.remove); if (!confirm(`Remove ${m.name || m.email}? This login is deleted. The team’s work stays.`)) return;
    try { const { error } = await sb.functions.invoke('admin', { body: { action: 'remove_member', user_id: d.remove } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); await reload('members'); toast('Removed'); render(); }
    catch (e) { fail(e, 'Not removed'); } return;
  }
  if (d.savecohort) {
    try { await q(sb.from('cohorts').update({ name: $('cn').value.trim(), start_date: $('cs').value, weeks: +$('cw').value, tracker_start_week: +$('ct').value || 3, interviews_per_week: +$('ci').value }).eq('id', S.cohort.id)); S.cohort = await q(sb.from('cohorts').select('*').single()); toast('Saved'); render(); }
    catch (e) { fail(e); } return;
  }
});
const resDone = e => e.method === 'iv' || (e.reached != null && e.reached !== '' && e.got != null && e.got !== '');
const resHtml = e => { if (!resDone(e)) return '<p class="lock" style="margin:0">Enter your results to see pass or fail against the kill line.</p>'; const o = outcome(e), ok = o.got >= e.pass, short = e.method === 'prac' && o.reached < e.n; return `<div class="result">${ok ? 'Pass' : 'Fail'} · ${o.got} of ${o.reached}</div><div class="meter"><i style="width:${Math.min(100, o.got / e.n * 100)}%"></i><b style="left:${Math.min(100, e.pass / e.n * 100)}%"></b></div><p class="lock" style="margin:0">Kill line: ${e.pass} of ${e.n}. Marked automatically.${short ? ` Reached ${o.reached} of ${e.n} planned.` : ''}</p>`; };
const jsteps = () => { const w = pullWeek(); return [...(w ? [{ id: 'results', t: 'Test results', req: 1 }, { id: 'interviews', t: 'Interviews' }, { id: 'learned', t: 'What we learned' }] : []), { id: 'hyp', t: w ? 'Revised hypothesis' : 'Starting hypothesis' }, { id: 'plan', t: 'Next week’s plan' }, { id: 'sign', t: 'Sign and submit', req: 1 }]; };
function jstatus() {
  const { cur: c, prev } = curEntry(), w = pullWeek(), tw = testOf(w), n = wkIv(w).length, ch = prev ? K.filter(k => c[k] !== prev[k]) : [];
  const st = {
    results: !tw ? ['warn', 'No test'] : (tw.closed_at || resDone(tw)) ? ['ok', 'Done'] : (tw.reached != null || tw.got != null) ? ['warn', 'In progress'] : ['', 'Not started'],
    interviews: n >= target() ? ['ok', 'Done'] : ['warn', n + ' of ' + target()],
    learned: String(c.learned).trim() ? ['ok', 'Done'] : ['', 'Not started'],
    hyp: K.some(k => !String(c[k] || '').trim()) ? ['bad', 'Incomplete'] : ch.length ? ['warn', ch.length + ' changed'] : ['ok', prev ? 'Unchanged' : 'Done'],
    plan: String(c.plan).trim() ? ['ok', 'Done'] : ['', 'Not started'],
    sign: c.signed_by?.length ? ['ok', 'Done'] : ['', 'Not started'],
  };
  return jsteps().map(x => ({ ...x, cls: st[x.id][0], label: st[x.id][1], done: x.id === 'hyp' ? st.hyp[0] !== 'bad' : x.id === 'results' ? !tw || st.results[0] === 'ok' : st[x.id][0] === 'ok' }));
}
function updStatus() {
  if (!$('railnav')) return; const L = jstatus(), { cur, prev } = curEntry();
  L.forEach(x => { const el = $('st-' + x.id); if (el) el.innerHTML = `<span class="tag ${x.cls}">${x.label}</span>`; });
  $('railnav').innerHTML = L.map((x, i) => `<button class="navi" data-jump="sec-${x.id}"><span><span class="lock">${i + 1}</span>&nbsp; ${x.t}</span><span class="tag ${x.cls}">${x.label}</span></button>`).join('');
  const miss = L.filter(x => x.req && !x.done), lf = $('left');
  if (lf) lf.innerHTML = miss.length ? `Before you submit: ${miss.map(x => `<a href="#" data-jump="sec-${x.id}">${x.t.toLowerCase()}</a>`).join(' and ')}.` : 'Ready to submit. You can edit until Thursday coaching.';
  document.querySelectorAll('[data-submit]').forEach(x => x.classList.toggle('soft', miss.length > 0));
  const dn = L.filter(x => x.done).length, mb = $('mbar'); if (mb) mb.innerHTML = `<b>${dn} of ${L.length}</b> sections done<div class="meter" style="margin:6px 0 0"><i style="width:${dn / L.length * 100}%"></i></div>`;
  const ch = prev ? K.filter(k => cur[k] !== prev[k]) : [], cs = $('chgsum');
  if (cs) cs.innerHTML = !prev ? '' : ch.length ? `Changed from ${prev.week ? 'Week ' + prev.week : 'start'}: ${ch.map(k => F[K.indexOf(k)]).join(', ')}.${lockedFor(pullWeek()) ? '' : ` <button class="btn" data-resetall="1" style="min-height:32px;padding:3px 10px;font-size:14px;margin-left:8px">Reset all to ${prev.week ? 'Week ' + prev.week : 'starting'} version</button>`}` : `No changes from ${prev.week ? 'Week ' + prev.week : 'start'} yet.`;
  const o = $('xres'), tw = testOf(pullWeek()); if (o && tw) o.innerHTML = resHtml(tw);
}
function helpFor(k) {
  const h = $('bhelp'); if (!h) return; const i = K.indexOf(k), { cur, prev } = curEntry();
  h.innerHTML = `<b>${F[i]}</b> · ${H[i]}${prev ? `<div style="margin-top:8px" class="lock">${prev.week ? 'Week ' + prev.week : 'Start'}: &ldquo;${esc(prev[k])}&rdquo; ${cur[k] === prev[k] ? '· unchanged' : `<button class="back" style="min-height:0;padding:0 0 0 8px" data-revert="${k}">Revert</button>`}</div>` : ''}`;
}
const saveTestDraft = debounce(async () => {
  const tw = testOf(pullWeek()); if (!tw || tw.closed_at) return; setSave('busy');
  try { await q(sb.from('tests').update(tw.method === 'prac' ? { reached: tw.reached, got: tw.got, surprise: tw.surprise || '' } : { surprise: tw.surprise || '' }).eq('id', tw.id)); setSave('ok'); }
  catch (e) { setSave('err'); fail(e); }
}, 700);
async function submitReport() {
  const miss = jstatus().filter(x => x.req && !x.done);
  if (miss.length) { const m = `<div class="err">Still needed: ${miss.map(x => x.t.toLowerCase()).join(' and ')}.</div>`; ['suberr', 'suberr2'].forEach(id => { if ($(id)) $(id).innerHTML = m; }); $('sec-' + miss[0].id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const w = pullWeek(), tw = testOf(w);
  if (!confirm(tw && !tw.closed_at ? 'Submit this report? It closes out the Week ' + w + ' test, and its result locks. You can keep editing the rest until Thursday coaching.' : 'Submit this report? You can keep editing until Thursday coaching.')) return;
  try {
    await savePullNow(); const { cur } = curEntry();
    if (tw && !tw.closed_at) { const upd = { surprise: tw.surprise || '', closed_at: new Date().toISOString(), closed_by: cur.signed_by || [] }; if (tw.method === 'prac') { upd.reached = tw.reached; upd.got = tw.got; } await q(sb.from('tests').update(upd).eq('id', tw.id)); await reload('tests'); }
    const r = await q(sb.from('pull_entries').update({ submitted_at: new Date().toISOString() }).eq('team_id', T()).eq('week', w).select().single());
    S.pull = S.pull.filter(p => p.id !== r.id).concat(r); toast('Submitted'); render();
  } catch (e) { fail(e); }
}
async function savePullNow() { const { draft } = curEntry(); if (draft) editPull('who', curEntry().cur.who); await new Promise(r => setTimeout(r, 800)); }

M.addEventListener('change', async ev => {
  const el = ev.target;
  if (el.id === 'xM' && (newEx || exWork)) { const g = id => $(id)?.value ?? ''; Object.assign(exSel === 'new' ? newEx : exWork, { name: g('xName'), element: g('xEl'), prediction: g('xPred'), design: g('xd'), action: g('xAct'), n: g('xN'), pass: g('xPass'), set_up_by: signed$('xby'), method: el.value }); render(); return; }
  if (el.dataset.move) {
    try { const { error } = await sb.functions.invoke('admin', { body: { action: 'move_member', user_id: el.dataset.move, team_id: el.value } }); if (error) throw new Error((await error.context?.json?.())?.error || error.message); await reload('members'); toast('Moved'); render(); }
    catch (e) { fail(e, 'Not moved'); }
  }
  if (el.name === 'pby') { editPull('signed_by', signed$('pby')); ['suberr', 'suberr2'].forEach(id => { if ($(id)) $(id).innerHTML = ''; }); updStatus(); return; }
});
M.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('tr.click')) ev.target.click(); });
function uePaint() {
  const c = ueCalc(ueCur);
  $('ueR').textContent = c.ratio.toFixed(1) + '×'; $('ueRn').textContent = ratioNote(c); $('ueOut').innerHTML = ueOut(c);
}
M.addEventListener('input', ev => {
  const el = ev.target, d = el.dataset;
  if (d.ue) { ueCur[d.ue] = el.value === '' ? '' : +el.value; uePaint(); return; }
  if (el.id === 'tn') { saveVenture(el.value); return; }
  if (el.classList.contains('blank')) { const k = d.k; editPull(k, el.textContent.replace(/\s+/g, ' ')); const { cur, prev } = curEntry(); el.classList.toggle('chg', !!prev && cur[k] !== prev[k]); helpFor(k); updStatus(); return; }
  if (el.id === 'xr' || el.id === 'xg') { const tw = testOf(pullWeek()); tw[el.id === 'xr' ? 'reached' : 'got'] = el.value === '' ? null : +el.value; saveTestDraft(); updStatus(); return; }
  if (el.id === 'xsur') { testOf(pullWeek()).surprise = el.value; saveTestDraft(); return; }
  if (d.pf) { editPull(d.pf, el.value); updStatus(); }
});
const saveVenture = debounce(async v => { try { await q(sb.from('teams').update({ venture: v }).eq('id', T())); await reload('teams'); } catch (e) { fail(e); } }, 700);
M.addEventListener('focusin', ev => { if (ev.target.classList?.contains('blank')) helpFor(ev.target.dataset.k); });
M.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.classList?.contains('blank')) ev.preventDefault(); });


sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && S.me) { S.me = null; loginScreen(); } });
start();
