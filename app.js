// New Ventures Tracker. Static page; all data and access rules live in Supabase.
// The publishable key below is meant to be public: what each person can read or write
// is enforced by the database's row-level security, not by this code.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { WORDS } from './words.js';

const SB_URL = 'https://xdnoztvepsgffykiqfgv.supabase.co';
const SB_KEY = 'sb_publishable_hKEJ2uA9q2so9p0WlnPgBw_LuADsEwX';
const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

// ---------- small helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const M = $('main');
let toastT;
function toast(msg, bad) { const t = $('toast'); t.textContent = msg; t.className = 'toast on' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = 'toast', bad ? 6000 : 2500); }
const fail = (e, what) => { console.error(e); checkSession(); toast(`${what || 'Couldn’t save'}: ${e?.message || e}`, true); };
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
let memEdit = null, memDel = null, pwEdit = null, pwMsg = '', lastSeen = null, teamPw = {}, pwDraft = {}, pwShown = new Set();
let ivSel = null, exSel = null, tab = 'journal', rosterOut = null;
const isIns = () => S.me?.role === 'instructor';
const T = () => isIns() ? S.viewTeam : S.me.team_id;
const team = () => S.teams.find(t => t.id === T());
const mine = arr => arr.filter(r => r.team_id === T());
const teamPull = () => mine(S.pull).sort((a, b) => a.week - b.week);
const teamIvs = () => mine(S.ivs).sort((a, b) => b.code.localeCompare(a.code, undefined, { numeric: true }));
const teamTests = () => mine(S.tests).sort((a, b) => a.week - b.week);
const target = () => S.cohort.interviews_per_week;
const tStart = () => S.cohort.tracker_start_week || 1;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const IC = { edit: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>', del: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>' };
const teamPeople = () => S.people.filter(p => p.team_id === T()).sort((a, b) => a.name.localeCompare(b.name));
// Names already signed stay on the list even after that person leaves the team.
const signList = sel => Array.isArray(sel) ? sel : String(sel || '').split(', ').filter(Boolean);
// A one-person team signs automatically: this is that person's name, or '' when the team needs checkboxes.
const soloSigner = (sel, dis) => { const on = signList(sel), ps = teamPeople(); return ps.length === 1 && on.every(n => n === ps[0].name) && (!dis || on.length) ? ps[0].name : ''; };
const signBox = (name, sel, dis) => {
  const solo = soloSigner(sel, dis);
  if (solo) return `<p style="margin:0">${esc(solo)}<input type="hidden" name="${name}" value="${esc(solo)}"></p>`;
  const on = signList(sel), names = [...new Set([...teamPeople().map(m => m.name), ...on])];
  return names.length ? `<div class="sign" role="group">${names.map(n => `<label><input type="checkbox" name="${name}" value="${esc(n)}" ${on.includes(n) ? 'checked' : ''} ${dis ? 'disabled' : ''}> ${esc(n)}</label>`).join('')}</div>` : '<p class="lock" style="margin:0"><a href="#home">Add your team members on Home</a> first, then sign here.</p>';
};
const signed$ = name => [...document.querySelectorAll(`input[name=${name}]:checked, input[name=${name}][type=hidden]`)].map(c => c.value);

// ---------- calendar ----------
// A program week opens on its session day (the weekday of start_date) and work is due the day before the next one.
// week_starts holds moved weeks (breaks): that week and every later one follow from the new date.
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const toD = d => new Date(d + 'T00:00:00');
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const startD = () => toD(S.cohort.start_date);
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtD = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const dFirst = () => DAYS[startD().getDay()], dLast = () => DAYS[(startD().getDay() + 6) % 7];
const moved = () => S.cohort.week_starts || {};
const weekStart = w => { const k = Object.keys(moved()).map(Number).filter(i => i > 1 && i <= w).sort((a, b) => b - a)[0]; return k ? addD(toD(moved()[k]), (w - k) * 7) : addD(startD(), (w - 1) * 7); };
const weekDue = w => addD(weekStart(w ? w + 1 : tStart()), -1);
const curWeek = () => { let w = 0; while (w < S.cohort.weeks && Date.now() >= weekStart(w + 1)) w++; return w; };
// The tracker's current week: 0 until the first tracked week opens. Week 0 holds the starting hypothesis.
const pullWeek = () => { const w = curWeek(); return w >= tStart() ? w : 0; };
const lockAt = w => { const d = weekStart(w ? w + 1 : tStart()); d.setHours(23, 59, 0, 0); return d; };
const lockedFor = w => !isIns() && Date.now() > lockAt(w);
const launched = w => Date.now() >= weekStart(w);

// ---------- domain rules ----------
const signed = v => !!String(v.conducted_by || '').trim();
const complete = v => !!v.target_match && signed(v) && v.scores.every(x => x) && v.scores.every((x, j) => x === 'n' || String(v.quotes[j] || '').trim());
const counts = v => v.week > 0 && v.target_match === 'Yes' && complete(v);
const whyNot = v => !v.week ? `Before Week ${tStart()}` : !v.target_match ? 'Target match not answered' : v.target_match !== 'Yes' ? 'Not the target customer' : !signed(v) ? 'No one signed it' : v.scores.some(x => !x) ? 'Scorecard not finished' : 'Quote missing';
const wkIv = w => teamIvs().filter(i => i.week === w && counts(i));
const testOf = w => teamTests().find(e => e.week === w);
const tally = e => { const r = S.ivs.filter(i => i.team_id === e.team_id).filter(i => i.week === e.week && i.target_match === 'Yes'); return { reached: r.length, got: r.filter(i => i.criterion === 1).length }; };
const outcome = e => e.method === 'iv' ? tally(e) : { reached: e.reached, got: e.got };
const res = e => { if (!e) return '<span class="tag">No test</span>'; if (!launched(e.week)) return '<span class="tag">Launches ' + dFirst().slice(0, 3) + '</span>'; if (!e.closed_at) return '<span class="tag warn">Running</span>'; const o = outcome(e); return o.got >= e.pass ? `<span class="tag ok">Pass · ${o.got} of ${o.reached}</span>` : `<span class="tag bad">Fail · ${o.got} of ${o.reached}</span>`; };
const lc = s => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
// the hypothesis in force: latest submitted entry whose week has closed
const curHyp = () => { const a = teamPull(), sub = a.filter(p => p.submitted_at); return sub.filter(p => Date.now() >= weekStart(p.week + 1)).pop() || sub.pop() || a[a.length - 1] || null; };
const hasHyp = h => !!h && K.some(k => String(h[k] || '').trim());
const pullSent = v => { const f = k => `<b>${esc(lc(String(v?.[k] || '…').trim().replace(/\.$/, '') || '…'))}</b>`; return `<p class="pullsent">We believe that ${f('who')} need to ${f('project')} because ${f('unavoidable')}. Their current options are ${f('looking')} but those options are lacking because ${f('lacking')}.</p>`; };
const pullDl = v => `<dl class="pull">${K.map((k, i) => `<dt>${F[i]}</dt><dd>${esc(cap(v[k]))}</dd>`).join('')}</dl>`;
const scTag = s => ({ c: '<span class="tag ok">Confirmed</span>', x: '<span class="tag bad">Contradicted</span>', n: '<span class="tag">Didn\'t come up</span>' }[s] || '');
const dots = sc => sc.map((x, j) => `<span class="dot ${x === 'c' ? '' : x === 'x' ? 'bad' : 'idle'}" title="${SCN[j]}: ${SCW[x]}" aria-label="${SCN[j]}: ${SCW[x]}" role="img"></span>`).join('');
const usd = x => (x < 0 ? '−$' : '$') + Math.abs(Math.round(x)).toLocaleString('en-US');
const fmtU = (u, v) => v === '' || v == null ? '—' : u === '$' ? usd(v) : u === '%' ? v + '%' : String(v);

// Unit economics: a live calculator only. Nothing is saved.
const ueStart = () => ({ price: '', ctd: '', freq: '', life: '', reach: '', conv: '' });
function ueCalc(d) {
  const [p, c, f, l, r, cv] = ['price', 'ctd', 'freq', 'life', 'reach', 'conv'].map(k => +d[k] || 0);
  const contrib = p - c, cac = cv > 0 ? r / (cv / 100) : 0, ltv = contrib * f * l, ratio = cac > 0 ? ltv / cac : 0, payback = contrib > 0 && f > 0 ? cac / (contrib * f / 12) : 0;
  return { contrib, cac, ltv, ratio, payback, margin: p ? contrib / p : 0 };
}
const ratioNote = c => Object.values(ueCur).some(x => x === '') ? 'Fill in all six numbers to see your ratio.' : c.ratio >= 3 ? 'Healthy: 3× or more.' : 'Below 3×. Change one input at a time to find the number that moves it most.';

// ---------- data ----------
const IVCOLS = 'id,team_id,code,week,held_on,interviewee,interviewee_role,location,conducted_by,target_match,scores,quotes,criterion,criterion_quote,surprises,hyp,created_at';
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

// ---------- branding ----------
const FONTS={'Hanken Grotesk':'"Hanken Grotesk",system-ui,sans-serif','Georgia (serif)':'Georgia,"Times New Roman",serif','System sans':'system-ui,-apple-system,"Segoe UI",sans-serif','Trebuchet':'"Trebuchet MS",system-ui,sans-serif','Monospace':'ui-monospace,Menlo,Consolas,monospace'};
const COVERS=[['gradient','Gradient'],['solid','Solid color'],['dots','Dots'],['grid','Grid'],['image','Your image']];
const PRESETS={
 navy:{label:'Navy',c1:'#012169',c2:'#2F5DB8',font:'Hanken Grotesk',radius:14,cover:'gradient'},
 green:{label:'Green',c1:'#14532D',c2:'#4C9A66',font:'Georgia (serif)',radius:8,cover:'dots'},
 purple:{label:'Purple',c1:'#5B2A86',c2:'#C0508A',font:'Trebuchet',radius:20,cover:'grid'},
 orange:{label:'Orange',c1:'#9A3412',c2:'#E8A23A',font:'System sans',radius:12,cover:'solid'}};
const {label:_l,...NAVY}=PRESETS.navy;
const BRAND0={name:'New Ventures',short:'NV',tag:'Customer discovery tracker',logo:'',img:'',...NAVY};
let BRAND = { ...BRAND0 };
// Branding ends up inside style and src attributes, so keep only values of the expected shape.
function cleanBrand(d) {
  const b = { ...BRAND0 }, hex = /^#[0-9a-f]{6}$/i, img = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
  if (!d || typeof d !== 'object') return b;
  for (const k of ['name', 'short', 'tag']) if (typeof d[k] === 'string') b[k] = d[k].slice(0, 80);
  for (const k of ['c1', 'c2']) if (hex.test(d[k])) b[k] = d[k];
  for (const k of ['logo', 'img']) if (typeof d[k] === 'string' && img.test(d[k])) b[k] = d[k];
  if (FONTS[d.font]) b.font = d.font;
  if (COVERS.some(x => x[0] === d.cover)) b.cover = d.cover;
  if (Number.isFinite(d.radius)) b.radius = Math.max(0, Math.min(24, d.radius));
  return b;
}
const rgb=h=>{const m=/^#?([0-9a-f]{6})$/i.exec(h||'');if(!m)return[1,33,105];const n=parseInt(m[1],16);return[n>>16&255,n>>8&255,n&255]};
const lumOf=h=>{const [r,g,b]=rgb(h).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*r+.7152*g+.0722*b};
const inkFor=h=>lumOf(h)>.4?'#1B2230':'#fff';
function coverBg(){const b=BRAND,g=`linear-gradient(135deg,${b.c1},${b.c2})`;
 if(b.cover==='solid')return {bg:b.c1,ink:inkFor(b.c1)};
 if(b.cover==='dots')return {bg:`radial-gradient(rgba(255,255,255,.24) 1.6px,transparent 1.7px) 0 0/18px 18px,${g}`,ink:inkFor(b.c1)};
 if(b.cover==='grid')return {bg:`linear-gradient(rgba(255,255,255,.13) 1px,transparent 1px) 0 0/28px 28px,linear-gradient(90deg,rgba(255,255,255,.13) 1px,transparent 1px) 0 0/28px 28px,${g}`,ink:inkFor(b.c1)};
 if(b.cover==='image'&&b.img)return {bg:`linear-gradient(rgba(0,0,0,.38),rgba(0,0,0,.6)),url('${b.img}') center/cover`,ink:'#fff'};
 return {bg:g,ink:lumOf(b.c1)+lumOf(b.c2)>.8?'#1B2230':'#fff'}}
function coverHTML(title,sub){const c=coverBg();
 return `<div class="cover" style="background:${c.bg};color:${c.ink}"><h1>${esc(title)}</h1>${sub?`<p>${esc(sub)}</p>`:''}</div>`}
const markHTML=()=>BRAND.logo?`<img src="${BRAND.logo}" alt="">`:esc(BRAND.short);
/* Branding page preview: the two places the brand shows most, a team's Home banner and the sign-in box */
const prevHTML=()=>`<div class="prev" id="bprev"><div><div class="k">Home page banner</div>${coverHTML('Team 1',BRAND.tag)}</div><div><div class="k">Sign-in box</div><div class="box psign"><div class="brand"><span class="mark ${BRAND.logo?'logo':''}" aria-hidden="true">${markHTML()}</span><div><b>${esc(BRAND.name)}</b><small>${esc(BRAND.tag)}</small></div></div><div aria-hidden="true"><i></i><i></i><i class="go"></i></div></div></div></div>`;
function applyBrand() {
  const st = document.documentElement.style, b = BRAND, c = b.c1;
  if (c.toLowerCase() === '#012169') ['--navy', '--navyInk', '--tint'].forEach(k => st.removeProperty(k));
  else {
    st.setProperty('--navy', `light-dark(${c},color-mix(in srgb,${c} 45%,#fff))`); st.setProperty('--navyInk', `light-dark(${inkFor(c)},#0E1116)`);
    st.setProperty('--tint', `light-dark(color-mix(in srgb,${c} 10%,#fff),color-mix(in srgb,${c} 24%,#0E1116))`);
  }
  st.setProperty('--r', b.radius + 'px'); st.setProperty('--hfont', FONTS[b.font]);
  document.querySelectorAll('.brand').forEach(el => { const m = el.querySelector('.mark'); m.classList.toggle('logo', !!b.logo); m.innerHTML = markHTML(); el.querySelector('b').textContent = b.name; });
  document.title = b.name + ' Tracker';
}
// Show the last known branding at once, then refresh it from the database.
async function loadBrand() {
  try { BRAND = cleanBrand(JSON.parse(localStorage.getItem('brand'))); } catch { /* first visit or storage blocked */ }
  applyBrand();
  try { const d = await q(sb.from('branding').select('data').limit(1).maybeSingle()); BRAND = cleanBrand(d?.data); applyBrand(); cacheBrand(); } catch (e) { console.error(e); }
}
function cacheBrand() { try { localStorage.setItem('brand', JSON.stringify(BRAND)); } catch { /* storage full or blocked */ } }
const saveBrand = debounce(async () => {
  try { await q(sb.from('branding').upsert({ cohort_id: S.cohort.id, data: BRAND }, { onConflict: 'cohort_id' })); cacheBrand(); toast('Branding saved'); } catch (e) { fail(e); }
}, 700);
function brandChanged(full) { applyBrand(); saveBrand(); if (full) { const y = scrollY; render(); scrollTo(0, y); } else if ($('bprev')) $('bprev').outerHTML = prevHTML(); }
// Uploads are resized in the browser, so any reasonable image works and pages stay fast.
async function readImg(file, key) {
  if (!file) return; const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const [mw, mh] = key === 'logo' ? [480, 160] : [1600, 900], w = im.naturalWidth || mw, h = im.naturalHeight || mh, k = Math.min(1, mw / w, mh / h);
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
    BRAND[key] = key === 'logo' ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', .82);
    if (key === 'img') BRAND.cover = 'image'; brandChanged(true);
  } catch (e) { fail(e, 'Couldn’t read that image'); } finally { URL.revokeObjectURL(url); }
}

// ---------- gate screens ----------
function gate(html) { $('app').hidden = true; const g = $('gate'); g.hidden = false; g.innerHTML = html; }
function loginScreen(msg) {
  gate(`<form class="box" id="loginF"><div class="brand"><span class="mark" aria-hidden="true"></span><div><b></b><small>${esc(BRAND.tag)}</small></div></div>
  <h1 style="font-size:22px">Sign in</h1>
  <label for="le">Username</label><input id="le" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required>
  <label for="lp">Password</label><input id="lp" type="password" autocomplete="current-password" required>
  ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
  <button class="btn pri" style="width:100%;justify-content:center;margin-top:18px">Sign in</button>
  <p class="lock" style="margin-bottom:0"><b>Forgot your password?</b> Ask your instructor to reset it.</p></form>`);
  applyBrand();
  $('loginF').onsubmit = async ev => {
    ev.preventDefault(); ev.submitter && (ev.submitter.disabled = true);
    const { error } = await sb.auth.signInWithPassword({ email: (v => v.includes('@') ? v : v + '@example.com')($('le').value.trim().toLowerCase()), password: $('lp').value });
    if (error) return loginScreen(error.message === 'Invalid login credentials' ? 'That username and password don’t match.' : error.message);
    start();
  };
}
// If the team's password was changed, this device has been signed out: say so instead of showing save errors.
async function checkSession() {
  if (!S.me) return true;
  const { error } = await sb.auth.getUser();
  if (!error || !(error.status === 401 || error.status === 403)) return true;
  S.me = null; await sb.auth.signOut({ scope: 'local' }); loginScreen('You’ve been signed out. Sign in with your team’s current password.');
  return false;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkSession(); });
const uname = e => e.replace(/@example\.com$/, '');
async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return loginScreen();
  try {
    S.me = await q(sb.from('members').select('*').eq('user_id', session.user.id).maybeSingle());
    if (!S.me) { await sb.auth.signOut(); return loginScreen('This login isn’t set up yet. Ask your instructor.'); }
    if (!await checkSession()) return;
    S.cohort = await q(sb.from('cohorts').select('*').single());
    await loadAll();
  } catch (e) { return gate(`<div class="box"><h1 style="font-size:22px">Couldn’t load the tracker</h1><p class="err">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Try again</button></div>`); }
  $('gate').hidden = true; $('app').hidden = false;
  $('meName').textContent = uname(S.me.email);
  render();
}
$('signout').onclick = async () => { await sb.auth.signOut(); S.me = null; teamPw = {}; pwDraft = {}; pwShown.clear(); rosterOut = null; pwMsg = ''; lastSeen = null; location.hash = ''; loginScreen(); };

// ---------- navigation ----------
const stuNav = [['home', 'Home'], ['pull', 'PULL Journal'], ['interviews', 'Interview Log'], ['experiments', 'Weekly tests'], ['math', 'Unit economics']];
const insNav = [['dashboard', 'All teams'], ['setup', 'Logins and weeks'], ['brand', 'Branding']];
function pages() { return isIns() ? (S.viewTeam ? [...insNav, ...stuNav] : insNav) : stuNav; }
function view() { const h = location.hash.slice(1), n = pages().map(x => x[0]); return n.includes(h) ? h : n[0]; }
function nav() {
  const cur = view(), w = pullWeek();
  $('who').textContent = isIns() ? 'Instructor' : (team()?.name || '');
  const n = Math.max(1, S.cohort.weeks - tStart() + 1), range = `Tracker: Weeks ${tStart()}–${S.cohort.weeks}`;
  $('wk').innerHTML = w === 0
    ? `<small><span>${range}</span></small><small><span>Opens ${fmtD(weekStart(tStart()))}</span></small>`
    : `<small><span>Week ${w}</span><span>${fmtD(weekStart(w))} – ${fmtD(weekDue(w))}</span></small><div class="steps" aria-hidden="true" style="grid-template-columns:repeat(${n},1fr)">${Array.from({ length: n }, (_, i) => `<i class="${tStart() + i < w ? 'done' : tStart() + i === w ? 'now' : ''}"></i>`).join('')}</div><small><span>${range}</span><span>${w - tStart() + 1} of ${n}</span></small>`;
  const link = ([h, t]) => `<a href="#${h}" class="${cur === h ? 'on' : ''}">${t}</a>`;
  $('nav').innerHTML = isIns()
    ? insNav.map(link).join('') + (S.viewTeam ? `<div class="navsect">${esc(team()?.name)}</div>` + stuNav.map(link).join('') : '')
    : stuNav.map(link).join('');
}
function render() {
  nav(); const v = view();
  M.innerHTML = (isIns() && stuNav.some(x => x[0] === v) ? `<div class="banner"><span>Viewing <b>${esc(team()?.name)}</b> as instructor. Read-only.</span><a href="#dashboard">← All teams</a></div>` : '') + V[v]();
  if (isIns() && stuNav.some(x => x[0] === v)) { M.querySelectorAll('input,textarea,select,[data-ev]').forEach(el => el.disabled = true); M.querySelectorAll('[data-saveiv],[data-deliv],[data-saveex],[data-closeex],[data-submit],[data-revert],[data-new],[data-saveteam],[data-memedit],[data-memdel],[data-memnew],[data-memsave],[data-memdelyes],[data-memcancel],[data-resetall]').forEach(el => el.hidden = true); }
  // On phones, tables stack and each cell shows its column name.
  M.querySelectorAll('table.stack').forEach(t => { const h = [...(t.tHead?.rows[0].cells || [])].map(c => c.textContent); for (const r of t.tBodies[0].rows) [...r.cells].forEach((c, i) => { c.dataset.l = h[i] || ''; }); });
  after[v]?.(); window.scrollTo(0, 0);
}
function closeDetail() { ivSel = null; exSel = null; ivFull = null; exWork = null; newEx = null; }
addEventListener('hashchange', () => { closeDetail(); memEdit = memDel = pwEdit = null; pwMsg = ''; pwDraft = {}; pwShown.clear(); if (S.me) render(); });
// Clicking the current page in the menu returns to its list from an open interview or test.
$('nav').addEventListener('click', ev => { const a = ev.target.closest('a'); if (a && a.getAttribute('href') === location.hash && (ivSel !== null || exSel !== null)) { closeDetail(); render(); } });

// ---------- autosave status ----------
let saveState = 'idle';
const savedLbl = () => saveState === 'busy' ? '<span class="saved busy">Saving…</span>' : saveState === 'err' ? '<span class="saved err">Not saved</span>' : saveState === 'ok' ? '<span class="saved">Saved</span>' : '';
function setSave(s) { saveState = s; const el = $('svst'); if (el) el.innerHTML = savedLbl(); }

// ---------- PULL entry editing ----------
function curEntry() {
  const w = pullWeek(), all = teamPull(), ex = all.find(p => p.week === w);
  const prev = all.filter(p => p.week < w).pop() || null;
  if (ex) return { cur: ex, prev, draft: false };
  const base = { team_id: T(), week: w, learned: '', evidence: [], plan: '', decisions: '', short_reason: '', signed_by: [], submitted_at: null };
  K.forEach(k => base[k] = prev ? prev[k] : '');
  return { cur: base, prev, draft: true };
}
async function putPull() {
  const { cur } = curEntry(); setSave('busy');
  const row = { team_id: T(), week: pullWeek(), evidence: cur.evidence, learned: cur.learned, plan: cur.plan, decisions: cur.decisions, short_reason: cur.short_reason, signed_by: cur.signed_by || [] };
  K.forEach(k => row[k] = cur[k]);
  const d = await q(sb.from('pull_entries').upsert(row, { onConflict: 'team_id,week' }).select().single());
  // Keep the local text: more may have been typed while this was saving.
  Object.assign(cur, { id: d.id, submitted_at: d.submitted_at }); setSave('ok');
}
const savePull = debounce(() => putPull().catch(e => { setSave('err'); fail(e); }), 700);
function editPull(k, v) {
  const e = curEntry();
  if (e.draft) { S.pull.push(e.cur); }
  const c = curEntry().cur; c[k] = v; savePull();
}

// ---------- views ----------
const V = {
home() {
  const t = team(), w = pullWeek(), ivw = wkIv(w), n = target(), h = curHyp(), ps = teamPeople();
  const memForm = (m, i) => `<tr><td><input id="mn" aria-label="Name" value="${esc(m.name)}" placeholder="Name"></td><td><input id="me" aria-label="Email" value="${esc(m.email)}" placeholder="Email"></td><td><input id="mp" aria-label="Phone" value="${esc(m.phone)}" placeholder="Phone"></td><td class="n"><button class="btn pri" data-memsave="${i}">Save</button> <button class="back" data-memcancel="1">Cancel</button></td></tr>`;
  const nameBox = `<div class="box"><label for="tn" style="margin-top:0">Team name</label><input id="tn" class="big" value="${esc(t.venture)}" placeholder="Name your team or venture"></div>`;
  // A new team sees three first steps, until the tracker opens and the basics are in place.
  const step = (done, title, note, btn) => `<li class="${done ? 'done' : ''}"><span class="num" aria-hidden="true">${done ? '✓' : ''}</span><div><b>${title}</b><div class="lock">${note}</div></div>${done ? '<span class="tag ok">Done</span>' : btn}</li>`;
  const entry = curEntry().cur, tw = w || tStart();
  const start = w && ps.length && hasHyp(h) ? '' : `<div class="box"><h2 style="margin:0">Get started</h2>${w ? '' : `<p class="lock" style="margin:4px 0 0">Weekly tracking opens in Week ${tw}, on ${fmtD(weekStart(tw))}.</p>`}<ol class="first">
  ${step(ps.length > 0, 'Add your team members', 'Your team shares one login, so everyone signs their work by name.', '<button class="btn pri" data-memnew="1">Add members</button>')}
  ${step(w ? hasHyp(h) : !!entry.submitted_at, `Write your ${w ? '' : 'starting '}hypothesis`, `Your best guess at who the customer is and what they need. Due ${fmtD(weekDue(w))}.`, `<a class="btn ${ps.length ? 'pri' : ''}" href="#pull">${hasHyp(entry) ? 'Continue' : 'Start'}</a>`)}
  ${step(!!testOf(tw), `Set up your Week ${tw} test`, w ? `Run it before ${fmtD(weekDue(tw))}.` : `Do this ${dFirst()}, ${fmtD(weekStart(tw))}, after your session.`, '<a class="btn" href="#experiments">Weekly tests</a>')}</ol></div>`;
  return coverHTML(t.name, BRAND.tag) + start + (!w ? nameBox : `<div class="toprow">
   ${nameBox}
   <div class="box mini"><div class="k">Interviews this week</div><div class="result">${ivw.length} <span class="of">of ${n}</span></div><div class="meter"><i style="width:${Math.min(100, ivw.length / Math.max(n, 1) * 100)}%"></i></div><div class="lock">${Math.max(0, n - ivw.length)} to go · due ${dLast().slice(0, 3)}</div><button class="btn pri" data-new="iv" style="width:100%;justify-content:center;margin-top:10px">+ Log interview</button></div>
  </div>`) + `${hasHyp(h) ? `<div class="box quote"><div class="row spread"><h3 style="margin:0">${w ? 'Current PULL hypothesis' : 'Starting hypothesis'}</h3><span class="lock">${w ? 'Testing in Week ' + w : entry.submitted_at ? 'Submitted' : 'Draft'}</span></div>${pullSent(h)}<div style="margin-top:14px"><a href="#pull" class="btn">Open PULL Journal</a></div></div>` : ''}
  <section class="members"><h2 style="margin-top:0">Team members</h2>${!ps.length && memEdit === null ? '<p class="lock" style="margin:0">No members yet.</p>' : `<table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th></th></tr></thead><tbody>${ps.map(m => memEdit === m.id ? memForm(m, m.id) : `<tr><td><b>${esc(m.name)}</b></td><td>${esc(m.email)}</td><td style="white-space:nowrap">${esc(m.phone)}</td><td class="n">${memDel === m.id ? `<span class="lock">Remove ${esc(m.name)}?</span> <button class="btn" data-memdelyes="${m.id}">Remove</button> <button class="back" data-memcancel="1">Cancel</button>` : `<button class="btn ico" data-memedit="${m.id}" title="Edit ${esc(m.name)}" aria-label="Edit ${esc(m.name)}">${IC.edit}</button> <button class="btn ico" data-memdel="${m.id}" title="Delete ${esc(m.name)}" aria-label="Delete ${esc(m.name)}">${IC.del}</button>`}</td></tr>`).join('')}${memEdit === 'new' ? memForm({ name: '', email: '', phone: '' }, 'new') : ''}</tbody></table>`}
  <div id="memerr"></div>
  ${memEdit === null ? '<div class="row" style="margin-top:12px"><button class="btn" data-memnew="1">+ Add member</button></div>' + (ps.length ? '<p class="lock" style="margin:8px 0 0">Removing a member doesn’t change work already signed with their name.</p>' : '') : ''}</section>`;
},

pull() {
  const all = teamPull(), w = pullWeek();
  const t = `<div class="tabs" role="tablist"><button role="tab" aria-selected="${tab === 'journal'}" class="${tab === 'journal' ? 'on' : ''}" data-tab="journal">Journal</button><button role="tab" aria-selected="${tab === 'timeline'}" class="${tab === 'timeline' ? 'on' : ''}" data-tab="timeline">Timeline</button></div>`;
  const head = `<h1>PULL Journal</h1><p class="sub">${w ? `One report each week: what your test and interviews showed, then your revised hypothesis for next week. Submit by ${dLast()} night. Entries lock after ${dFirst()}’s session.` : 'PULL describes real demand: a <b>P</b>roject your customer has, why it’s <b>U</b>navoidable, how they’re <b>L</b>ooking to solve it today, and where those options are <b>L</b>acking. Start with your best guess. You’ll revise it every week.'}</p>`;
  if (tab === 'timeline' && w) {
    if (!all.length) return head + t + '<div class="box empty">No entries yet.</div>';
    return head + t + `<div class="scroll"><table><thead><tr><th>Field</th>${all.map(p => `<th>${p.week ? 'Week ' + p.week : 'Start'}${p.submitted_at ? '' : ' (draft)'}</th>`).join('')}</tr></thead><tbody>${K.map((k, i) => `<tr><th>${F[i]}</th>${all.map((p, j) => `<td class="${j && p[k] !== all[j - 1][k] ? 'chg' : ''}">${esc(cap(p[k]))}</td>`).join('')}</tr>`).join('')}<tr><th>That week’s test</th>${all.map(p => { const e = testOf(p.week); return `<td>${e ? `<div style="margin-bottom:4px">${esc(e.name)}</div>${res(e)}` : '<span class="lock">No test</span>'}</td>`; }).join('')}</tr><tr><th>Written by</th>${all.map(p => `<td>${esc((p.signed_by || []).join(', ') || '—')}</td>`).join('')}</tr></tbody></table></div><p class="lock">Highlighted cells changed from the prior week. Read across: did the hypothesis change after a fail, and hold after a pass?</p>`;
  }
  const { cur: c, prev } = curEntry(), n = wkIv(w).length, tw = testOf(w), sub = !!c.submitted_at, lk = lockedFor(w), ro = lk || isIns();
  const L0 = jsteps(), num = id => L0.findIndex(x => x.id === id) + 1, hasNext = w < S.cohort.weeks, logged = teamIvs().filter(i => i.week === w);
  const prevLbl = prev ? (prev.week ? 'Week ' + prev.week : 'starting') : '';
  const card = (id, title, purpose, body) => `<section class="step" id="sec-${id}"><header><span class="num">${num(id)}</span><div><h2>${title}</h2><p class="purpose">${purpose}</p></div><span id="st-${id}"></span></header>${body}</section>`;
  const bl = (k, i) => `<span class="blank${prev && c[k] !== prev[k] ? ' chg' : ''}" data-k="${k}" data-ph="${F[i].toLowerCase()}" role="textbox" aria-label="${F[i]}" ${ro ? '' : 'contenteditable="plaintext-only"'}>${esc(lc(String(c[k] || '')))}</span>`;
  const resBox = !tw ? '<p class="lock" style="margin:0">No test was set up for this week. Instructors will see that.</p>' : `<div class="strip"><b>${esc(tw.name)}</b><br>Counts as a yes: ${esc(tw.action)} · Pass needs <b>${tw.pass} of ${tw.n}</b></div>${tw.method === 'iv' ? (o => `<div class="grid"><div><label>Target-customer interviews logged</label><input disabled value="${o.reached}"></div><div><label>Met the criterion</label><input disabled value="${o.got}"></div></div><p class="lock">Tallied from the interview log. Teams can’t edit these numbers.</p>`)(tally(tw)) : `<div class="grid"><div><label for="xr">People actually reached</label><input id="xr" type="number" min="0" value="${tw.reached ?? ''}" ${tw.closed_at || ro ? 'disabled' : ''}></div><div><label for="xg">Met the criterion</label><input id="xg" type="number" min="0" value="${tw.got ?? ''}" ${tw.closed_at || ro ? 'disabled' : ''}></div></div>`}<div id="xres" style="margin:16px 0 0"></div><label for="xsur">Results analysis</label><p class="hint" id="hxsur">What the numbers show, and anything that surprised you.</p><textarea id="xsur" aria-describedby="hxsur" ${tw.closed_at || ro ? 'disabled' : ''}>${esc(tw.surprise || '')}</textarea><p class="lock" style="margin:10px 0 0"><a href="#experiments" data-e="${tw.id}">Open the full test</a></p>`;
  const lead = !w ? '' : `<div class="band" style="margin-top:12px">Look back <span>What happened this week</span></div>
  ${card('results', 'Test results', 'Did your test pass its success threshold? Enter your numbers and we mark it pass or fail.', resBox)}
  ${card('interviews', 'Interviews', `You need ${target()} interviews with your target customer every week. Counted ones link to the Interview Log.`, `<div class="row" style="margin-bottom:4px"><b>${n} of ${target()}</b> counted this week</div><div class="meter" style="margin:6px 0 14px"><i style="width:${Math.min(100, n / Math.max(target(), 1) * 100)}%"></i></div><div class="row">${logged.map(v => `<a class="tag ${counts(v) ? 'link' : 'warn'}" href="#interviews" data-i="${v.id}">${v.code}${counts(v) ? '' : ' · not counted'}</a>`).join('') || '<span class="lock">None logged yet</span>'}<a class="btn" href="#interviews" data-new="iv" style="min-height:32px;padding:3px 10px;font-size:14px">+ Log interview</a></div>${n < target() ? `<details class="plain" ${c.short_reason ? 'open' : ''}><summary>Don't have ${target()} interviews completed? Explain why not</summary><div><textarea id="psh" data-pf="short_reason" rows="2" aria-label="Why are you short this week?" ${ro ? 'disabled' : ''}>${esc(c.short_reason)}</textarea><p class="lock" style="margin:4px 0 0">You can submit short. Your reason shows on the instructor dashboard.</p></div></details>` : ''}`)}
  ${card('learned', 'What we learned', 'Pull the test and the interviews together. What changed your mind, and what did not?', `<textarea id="pw" data-pf="learned" aria-label="What we learned" ${ro ? 'disabled' : ''}>${esc(c.learned)}</textarea><p class="hint" style="margin:6px 0 0">Say what you dropped as well as what you added.</p>`)}
  <div class="band">Look ahead <span>What you will do next</span></div>`;
  const label = !w ? 'Starting hypothesis' : hasNext ? `Week ${w} report` : 'Final report', subLbl = w ? `Week ${w} report` : 'starting hypothesis';
  return head + (w ? t : '') + `<div class="mbar" id="mbar"></div><div class="two"><div>
  <div class="row spread" style="margin-bottom:6px"><h2 style="margin:0;font-size:22px">${label}</h2><div class="row"><span id="svst">${savedLbl()}</span>${sub ? '<span class="tag ok">Submitted</span>' : lk ? '<span class="tag bad">Locked</span>' : `<span class="tag warn">Due ${dLast().slice(0, 3)} ${fmtD(weekDue(w))}</span>`}</div></div>
  ${lk ? '<div class="err">This week is locked. Ask your instructor if something needs fixing.</div>' : ''}
  ${lead}
  ${card('hyp', !w ? 'Your best guess today' : !hasNext ? 'Final hypothesis' : `${prev ? 'Revised hypothesis' : 'Hypothesis'} to test in Week ${w + 1}`, prev ? `Read it as one sentence. Click any highlighted part to edit it. It starts as your ${prevLbl} hypothesis.` : 'Click each blank to fill it in. Guidance appears below.', `<p class="sentence">We believe that ${bl('who', 0)} need to ${bl('project', 1)} because ${bl('unavoidable', 2)}. Their current options are ${bl('looking', 3)} but those options are lacking because ${bl('lacking', 4)}.</p><div class="help" id="bhelp" aria-live="polite"><span class="lock">${prev ? 'Click a highlighted part to see guidance for it.' : 'Click a blank to see what goes there.'}</span></div><p class="lock" id="chgsum" style="margin:10px 0 0"></p>`)}
  ${!hasNext ? '' : card('plan', w ? `Next week's plan` : `Plan for Week ${tStart()}`, `Who you'll interview and the test you'll propose. You'll set the test up after ${dFirst()}'s session.`, `<label for="ppl" style="margin-top:0">${w ? `Plan for Week ${w + 1}` : 'First interviews and test'}</label><p class="hint" id="hppl">Who do you plan to interview, and what do you plan to test? Why?</p><textarea id="ppl" data-pf="plan" aria-describedby="hppl" ${ro ? 'disabled' : ''}>${esc(c.plan)}</textarea><label for="pd">Other decisions</label><p class="hint" id="hpd">Team, process or scope choices that aren't part of the hypothesis.</p><textarea id="pd" data-pf="decisions" aria-describedby="hpd" ${ro ? 'disabled' : ''}>${esc(c.decisions)}</textarea>`)}
  ${card('sign', 'Sign and submit', soloSigner(c.signed_by, ro) ? (ro || sub ? '' : 'Submitting signs this report with your name.') : 'Check everyone who worked on this report. The team shares one login, so this is how instructors see who did what.', `${signBox('pby', c.signed_by, ro)}${sub ? `<p style="margin:16px 0 0"><span class="tag ok">Submitted ${fmtD(new Date(c.submitted_at))} · you can edit until ${dFirst()}’s session</span></p>` : ro ? '' : `<div style="margin-top:18px"><button class="btn pri" data-submit="1" style="width:100%;justify-content:center">Submit ${subLbl}</button><div id="suberr2"></div></div>`}`)}
  </div>
  <aside class="sticky" id="rail"><div class="box"><h3>Your report</h3><div id="railnav"></div>${sub || ro ? '' : `<div id="left" class="lock" style="margin:10px 0 0"></div><button class="btn pri" data-submit="1" style="width:100%;justify-content:center;margin-top:12px">Submit ${subLbl}</button><div id="suberr"></div>`}</div></aside></div>
  ${all.some(p => p.week < w) ? '<h2>Earlier weeks</h2>' : ''}${all.filter(p => p.week < w).reverse().map(p => `<details><summary><b>${p.week ? 'Week ' + p.week + ' entry' : 'Starting hypothesis'}</b><span class="row" style="gap:6px">${testOf(p.week) ? res(testOf(p.week)) : ''}<span class="tag">${p.submitted_at ? 'Submitted' : 'Not submitted'}</span></span></summary><div>${(e => e ? `<div class="box" style="margin:0 0 14px"><div class="row spread"><div><div class="k">Week ${e.week} test · ${e.method === 'iv' ? 'Interviews' : 'Practical'}</div><b>${esc(e.name)}</b></div>${res(e)}</div><p class="lock" style="margin:6px 0 0">Success threshold: ${e.pass} of ${e.n} (${esc(lc(e.action))}). <a href="#experiments" data-e="${e.id}">Open test</a></p>${e.surprise ? `<p style="margin:8px 0 0"><b>Results analysis:</b> ${esc(e.surprise)}</p>` : ''}</div>` : '')(testOf(p.week))}${pullDl(p)}${p.learned ? `<p><b>What we learned:</b> ${esc(p.learned)}</p>` : ''}${p.plan ? `<p><b>Plan for next week:</b> ${esc(p.plan)}</p>` : ''}${p.decisions ? `<p><b>Decisions:</b> ${esc(p.decisions)}</p>` : ''}${p.short_reason ? `<p><b>Short on interviews because:</b> ${esc(p.short_reason)}</p>` : ''}${p.signed_by?.length ? `<p class="lock">Written by ${esc(p.signed_by.join(', '))}</p>` : ''}</div></details>`).join('')}`;
},

interviews() {
  if (ivSel !== null) return ivDetail();
  const w = pullWeek(), list = teamIvs();
  return `<div class="row spread"><div><h1>Interview Log</h1><p class="sub">${w ? `${list.length} logged · ${wkIv(w).length} of ${target()} counted this week` : `From Week ${tStart()}, log ${target()} interviews with your target customer every week.`}</p></div><button class="btn pri" data-new="iv">+ Log interview</button></div>
  ${list.length ? `<table class="stack"><thead><tr><th>ID</th><th>Date</th><th>Interviewee</th><th>Role/Company</th><th>Conducted by</th><th>Week</th><th>Target match</th><th>Counts toward ${target()}</th><th>Test criterion</th><th>PULL scorecard</th></tr></thead><tbody>${list.map(v => `<tr class="click" data-i="${v.id}" tabindex="0"><td style="white-space:nowrap">${v.code}</td><td style="white-space:nowrap">${v.held_on ? fmtD(new Date(v.held_on + 'T00:00:00')) : '—'}</td><td>${esc(v.interviewee || '—')}</td><td>${esc(v.interviewee_role || '—')}</td><td>${signed(v) ? esc(v.conducted_by) : '<span class="tag warn">Not signed</span>'}</td><td>${v.week || '—'}</td><td>${v.target_match || '—'}</td><td>${counts(v) ? '<span class="tag ok">Yes</span>' : `<span class="tag warn">No</span><div class="lock">${whyNot(v)}</div>`}</td><td>${v.criterion === 1 ? '<span class="tag ok">Meets it</span>' : v.criterion === 0 ? '<span class="tag">Doesn\'t</span>' : '<span class="lock">n/a</span>'}</td><td style="white-space:nowrap">${dots(v.scores)}</td></tr>`).join('')}</tbody></table>
  <p class="lock" style="margin-top:10px">Scorecard dots, in order: Project, Unavoidable, Looking, Lacking. <span class="dot"></span>confirmed <span class="dot bad"></span>contradicted <span class="dot idle"></span>didn’t come up.<br>To count toward your ${target()}, an interview needs a target customer, a signature, all four scorecard marks, and a quote for each confirmed or contradicted mark.</p>` : '<div class="box empty">No interviews yet.</div>'}`;
},

experiments() {
  if (exSel !== null) return exDetail();
  const w = pullWeek(), list = teamTests(), next = [w || tStart(), w ? w + 1 : 0].find(i => i && i <= S.cohort.weeks && !testOf(i));
  return `<div class="row spread hdrrow"><div><h1>Weekly tests</h1><p class="sub">One test every week. Set it up ${dFirst()} after your session and finish it by ${dLast()}. You report its results in your PULL Journal. Shorter tests are fine.</p></div><div class="hdract">${next ? `<button class="btn pri" data-new="ex" data-wk="${next}">+ Set up ${w ? 'new' : 'Week ' + next} test</button>` : ''}</div></div>
    ${list.length ? `<table class="stack"><thead><tr><th>Week</th><th>Test</th><th>Test Type</th><th>Success threshold</th><th>Set up by</th><th>Result</th></tr></thead><tbody>${list.map(e => `<tr class="click" data-e="${e.id}" tabindex="0"><td>${e.week}</td><td>${esc(e.name)}</td><td>${e.method === 'iv' ? 'Interviews' : 'Practical'}</td><td>${e.pass} of ${e.n}</td><td>${esc((e.set_up_by || []).join(', ') || '—')}</td><td>${res(e)}</td></tr>`).join('')}</tbody></table>` : '<div class="box empty">No tests yet.</div>'}`;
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
  const w = pullWeek(), n = target();
  if (!S.teams.length) return `<h1>All teams</h1><div class="box empty">No teams yet. <a href="#setup">Create team logins</a> to set them up.</div>`;
  const rows = S.teams.map(t => {
    const P = S.pull.filter(p => p.team_id === t.id).sort((a, b) => a.week - b.week), e = P.find(p => p.week === w);
    const ivn = S.ivs.filter(i => i.team_id === t.id && i.week === w && counts(i)).length;
    const tests = S.tests.filter(x => x.team_id === t.id), tw = tests.find(x => x.week === (w || tStart())), people = S.people.filter(p => p.team_id === t.id).length;
    let same = 0; for (let i = P.length - 1; i > 0 && K.every(k => P[i][k] === P[i - 1][k]); i--) same++;
    const past = Array.from({ length: Math.max(0, w - tStart()) }, (_, i) => tests.find(x => x.week === tStart() + i)).map(x => x ? res(x) : '<span class="tag">—</span>');
    const why = [!people && ['warn', 'No members added'], !e?.submitted_at && ['bad', !w ? (hasHyp(e) ? 'Starting hypothesis not submitted' : 'No starting hypothesis') : e ? 'PULL entry not submitted' : 'PULL entry missing'], w && !tw && ['bad', 'Test not set up'], w && ivn < n && ['warn', `${ivn} of ${n} interviews`], e?.short_reason && ['warn', 'Short reason given'], same >= 3 && ['warn', `No hypothesis change in ${same} weeks`]].filter(Boolean);
    return { t, e, ivn, tw, past, why };
  }).sort((a, b) => b.why.filter(x => x[0] === 'bad').length - a.why.filter(x => x[0] === 'bad').length || b.why.length - a.why.length || a.t.name.localeCompare(b.t.name, undefined, { numeric: true }));
  const need = rows.filter(r => r.why.length).length;
  return `<h1>All teams · ${w ? 'Week ' + w : 'Before Week ' + tStart()}</h1><p class="sub">${w ? `Entries due ${dLast()} night, before ${dFirst()}’s session.` : `Starting hypotheses due ${fmtD(weekDue(0))}.`} <b>${need} of ${rows.length} teams need attention.</b> Click a team to open its pages.</p>
  <table class="stack"><thead><tr><th>Team</th><th>Needs attention</th>${w ? '<th class="n">Interviews</th>' : ''}<th>Week ${w || tStart()} test</th>${w > tStart() ? '<th>Earlier tests</th>' : ''}</tr></thead><tbody>${rows.map(r => `<tr class="click" data-team="${r.t.id}" tabindex="0"><td><b>${esc(r.t.name)}</b><div class="lock">${esc(r.t.venture)}</div></td><td><div class="why">${r.why.length ? r.why.map(([c, x]) => `<span class="tag ${c}">${x}</span>`).join('') : '<span class="tag ok">On track</span>'}</div></td>${w ? `<td class="n">${r.ivn} / ${n}</td>` : ''}<td>${r.tw ? res(r.tw) : `<span class="tag ${w ? 'bad' : ''}">Not set up</span>`}</td>${w > tStart() ? `<td><div class="why">${r.past.join('')}</div></td>` : ''}</tr>`).join('')}</tbody></table>`;
},

setup() {
  S.viewTeam = null; nav(); const c = S.cohort;
  const opt = (a, b, v) => Array.from({ length: b - a + 1 }, (_, i) => a + i).map(x => `<option value="${x}" ${x === v ? 'selected' : ''}>Week ${x}</option>`).join('');
  const logins = S.members.filter(m => m.role === 'student').sort((a, b) => a.email.localeCompare(b.email, undefined, { numeric: true })), ins = S.members.filter(m => m.role === 'instructor');
  const seen = m => !lastSeen ? '…' : lastSeen[m.user_id] ? fmtD(new Date(lastSeen[m.user_id])) : 'Never';
  const pwCell = m => pwEdit === m.user_id ? `<div class="pwrow"><input id="pwNew" type="text" autocomplete="off" spellcheck="false" aria-label="New password for ${esc(uname(m.email))}" placeholder="New password"><button class="btn" data-pwgen="1">Generate</button><button class="btn pri" data-pwsave="${m.user_id}">Save</button><button class="back" data-pwcancel="1">Cancel</button></div><div id="pwerr"></div>` : `<button class="btn" data-pwset="${m.user_id}">Reset password</button>`;
  // Team passwords can be looked up and edited; the instructor password can only be reset.
  const teamPwCell = m => {
    const id = m.user_id, cur = teamPw[id] ?? '', val = pwDraft[id] ?? cur, dirty = val !== cur, show = dirty || pwShown.has(id), n = esc(uname(m.email));
    return `<div class="pwrow"><input type="text" class="mono ${show ? '' : 'masked'}" data-teampw="${id}" value="${esc(val)}" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Password for ${n}" placeholder="${lastSeen ? 'Set a password' : ''}">${dirty ? `<button class="btn pri" data-tpsave="${id}">Save</button><button class="back" data-tpcancel="${id}">Cancel</button>` : cur ? `<button class="btn" data-tpshow="${id}" aria-label="${show ? 'Hide' : 'Show'} password for ${n}">${show ? 'Hide' : 'Show'}</button>` : `<button class="btn" data-tpgen="${id}" aria-label="Generate a password for ${n}">Generate</button>`}</div>`;
  };
  return `<h1>Logins and weeks</h1><p class="sub">Settings for the whole program. Changes save as you make them.</p>
  <h2>Program dates</h2><div class="box"><p class="hint" style="margin:0">Weeks run ${dFirst()} to ${dLast()}. The weekly session is on the first day, and entries and test results are due on the last. To add a break or holiday, move the start of the week after it. Every later week shifts too.</p>
  <div class="grid" style="margin-bottom:14px"><div><label for="cdow">First day of the week</label><select id="cdow">${[1, 2, 3, 4, 5, 6, 0].map(n => `<option value="${n}" ${n === startD().getDay() ? 'selected' : ''}>${DAYS[n]}</option>`).join('')}</select></div><div><label for="cd1">Week 1 begins</label><input id="cd1" type="date" data-wkstart="1" value="${esc(c.start_date)}"></div></div>
  <div class="scroll"><table><thead><tr><th>Week</th><th>Starts</th><th>Dates</th><th>Tracker</th></tr></thead><tbody>${Array.from({ length: c.weeks }, (_, k) => k + 1).map(i => `<tr><td style="white-space:nowrap"><b>Week ${i}</b></td><td><input type="date" data-wkstart="${i}" value="${iso(weekStart(i))}" aria-label="Week ${i} starts" style="width:auto;min-width:10.5em">${moved()[i] ? ` <button class="back" data-wkreset="${i}">Reset</button>` : ''}</td><td style="white-space:nowrap">${fmtD(weekStart(i))} – ${fmtD(weekDue(i))}</td><td>${i >= tStart() ? '<span class="tag ok">Tracked</span>' : '<span class="tag">Before the tracker starts</span>'}</td></tr>`).join('')}</tbody></table></div></div>
  <h2>Tracker weeks</h2><div class="box"><p class="hint" style="margin:0">Most programs start interviews and tests in Week 1. If yours opens with other work first, choose a later start.</p>
  <div class="grid"><div><label for="cs">Tracker starts in</label><select id="cs">${opt(1, 20, tStart())}</select></div><div><label for="ce">Tracker ends in</label><select id="ce">${opt(tStart(), 20, c.weeks)}</select></div><div><label for="ci">Interviews per week</label><input id="ci" type="number" min="0" max="50" value="${c.interviews_per_week}"></div></div>
  <p class="lock" style="margin:14px 0 0">Set the start before the program begins.</p></div>
  <h2>Team logins</h2><p class="hint">Each team shares one username and password. If a team forgets its password, look it up here. Changing it signs the team out everywhere.</p>
  ${pwMsg ? `<div class="okmsg" role="status">${pwMsg}</div>` : ''}
  ${rosterOut ? `<div class="box" style="border-color:var(--navy)"><div class="row spread"><h3 style="margin:0">New logins</h3><div class="row"><button class="btn" data-copyroster="1">Copy all</button><button class="btn" data-dlroster="1">Download CSV</button></div></div>
   <table class="stack"><thead><tr><th>Username</th><th>Team</th><th>Result</th><th>Password</th></tr></thead><tbody>${rosterOut.map(r => `<tr><td>${esc(r.username)}</td><td>${esc(r.team)}</td><td>${r.status === 'created' ? '<span class="tag ok">Created</span>' : r.status === 'exists' ? '<span class="tag">Already exists</span>' : `<span class="tag bad">Error</span><div class="lock">${esc(r.error)}</div>`}</td><td class="mono">${esc(r.password || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <table class="stack"><thead><tr><th>Team</th><th>Username</th><th>Password</th><th>Last sign-in</th><th></th></tr></thead><tbody>${logins.map(m => `<tr><td><b>${esc(S.teams.find(x => x.id === m.team_id)?.name || '—')}</b></td><td>${esc(uname(m.email))}</td><td>${teamPwCell(m)}</td><td>${seen(m)}</td><td class="n"><button class="btn ico" data-remove="${m.user_id}" title="Delete login ${esc(uname(m.email))}" aria-label="Delete login ${esc(uname(m.email))}">${IC.del}</button></td></tr>`).join('')}${ins.map(m => `<tr><td><b>Instructors</b></td><td>${esc(uname(m.email))}</td><td>${pwCell(m)}</td><td>${seen(m)}</td><td></td></tr>`).join('')}</tbody></table>
  <div class="row" style="margin-top:14px"><label for="tcount" style="margin:0">Number of teams</label><input id="tcount" type="number" min="1" max="40" value="${Math.max(logins.length, 1)}" style="width:6em"><button class="btn" data-mklogins="1">Create missing logins</button></div>`;
},

brand() {
  S.viewTeam = null; nav(); const b = BRAND;
 return `<h1>Branding</h1><p class="sub">Make the tracker look like your program. Changes apply to every screen, including the sign-in page, and save as you make them.</p>
 ${prevHTML()}
 <h2 style="margin-top:0">Start from a look</h2><div class="swatches" style="margin-bottom:22px">${Object.entries(PRESETS).map(([k,p])=>`<button class="swatch" data-preset="${k}"><i style="background:linear-gradient(135deg,${p.c1},${p.c2})"></i><span>${p.label}</span></button>`).join('')}</div>
 <div class="box">
 <div class="grid"><div><label for="bname" style="margin-top:0">Program name</label><input id="bname" value="${esc(b.name)}"></div><div><label for="bshort" style="margin-top:0">Short mark (2 to 3 letters)</label><input id="bshort" maxlength="3" value="${esc(b.short)}"></div></div>
 <label for="btag">Tagline</label><input id="btag" value="${esc(b.tag)}">
 <h3 class="subh">Logo</h3><p class="hint" id="hblogo">Shows in the sidebar and on the sign-in page, always on white. Without one, the short mark is used.</p>
 <div class="row"><input id="blogo" type="file" accept="image/*" aria-describedby="hblogo" style="width:auto">${b.logo?'<button class="btn" data-rmlogo="1">Remove logo</button>':''}</div>
 <h3 class="subh">Colors and type</h3>
 <div class="grid"><div><label for="bc1" style="margin-top:0">Primary color</label><div class="colorrow"><input id="bc1" type="color" value="${esc(b.c1)}"><span class="lock">Buttons, links and highlights</span></div></div><div><label for="bc2" style="margin-top:0">Second color</label><div class="colorrow"><input id="bc2" type="color" value="${esc(b.c2)}"><span class="lock">Cover banner blend</span></div></div></div>
 <div class="grid"><div><label for="bfont">Heading font</label><select id="bfont">${Object.keys(FONTS).map(f=>`<option ${f===b.font?'selected':''}>${f}</option>`).join('')}</select></div><div><label for="brad">Corner roundness <span class="lock" id="bradv">${b.radius}px</span></label><input id="brad" type="range" min="0" max="24" value="${b.radius}"></div></div>
 <h3 class="subh">Cover banner</h3><p class="hint">Shown at the top of each team's Home page.</p>
 <div class="grid"><div><label for="bcover" style="margin-top:0">Style</label><select id="bcover">${COVERS.map(([k,t])=>`<option value="${k}" ${k===b.cover?'selected':''}>${t}</option>`).join('')}</select></div><div><label for="bimg" style="margin-top:0">Cover image</label><div class="row"><input id="bimg" type="file" accept="image/*" style="width:auto">${b.img?'<button class="btn" data-rmimg="1">Remove image</button>':''}</div></div></div>
 </div>
 <p class="lock" style="margin-top:12px">Colors adjust automatically in dark mode. Status colors (green, amber, red) stay the same for every program so results read the same everywhere.</p>`},
};

// ---------- detail screens ----------
let ivFull = null;
function ivDetail() {
  const isNew = ivSel === 'new', w = pullWeek();
  const v = isNew ? (ivFull ||= { id: null, code: 'New', week: w, held_on: iso(new Date()), interviewee: '', interviewee_role: '', location: '', conducted_by: '', hyp: null, target_match: null, scores: ['', '', '', ''], quotes: ['', '', '', ''], criterion: null, criterion_quote: '', transcript: '', surprises: '', notes: '' }) : ivFull;
  if (!v) return '<p class="lock">Loading…</p>';
  const lk = lockedFor(v.week), nxt = 'I-' + String(Math.max(0, ...teamIvs().map(x => +x.code.slice(2) || 0)) + 1).padStart(2, '0'), dis = lk ? 'disabled' : '';
  const hyp = isNew ? curHyp() : v.hyp, hlabel = isNew ? 'The hypothesis you’re testing now' : 'The hypothesis when this interview was logged';
  const te = testOf(v.week);
  const tbox = te && te.method === 'iv' ? `<h2>Week ${v.week} test</h2><div class="box"><p style="margin-top:0"><b>Criterion:</b> ${esc(te.action)}</p><div class="seg"><label><input type="radio" name="crit" value="1" ${v.criterion === 1 ? 'checked' : ''} ${dis}><span>Meets it</span></label><label><input type="radio" name="crit" value="0" ${v.criterion === 0 ? 'checked' : ''} ${dis}><span>Doesn’t</span></label></div><input id="ivcq" style="margin-top:8px" placeholder="Quote that shows it (required)" value="${esc(v.criterion_quote)}" ${dis}><p class="lock">This tallies into the Week ${v.week} test automatically.</p></div>` : '';
  const weeks = Array.from({ length: S.cohort.weeks + 1 }, (_, i) => i).filter(i => i === v.week || ((i === 0 || i >= tStart()) && i <= w && !lockedFor(i)));
  return `<button class="back" data-back="iv">← All interviews</button><h1>${isNew ? 'Log a new interview' : esc(v.code)}</h1><p class="sub">${v.week ? `Week ${v.week} interview` : `Before Week ${tStart()}`}${isNew ? ' · will be saved as ' + nxt : ''}${lk ? ' · locked' : ''}</p>
  <div class="box quote"><div class="row spread"><div class="k">${hlabel}</div>${hasHyp(hyp) ? `<span class="lock">From your ${hyp.week ? `Week ${hyp.week} entry` : 'starting hypothesis'}</span>` : ''}</div>${hasHyp(hyp) ? pullSent(hyp) + (isNew ? '<p class="lock" style="margin-bottom:0">Saved with the interview. If the hypothesis changes later, this interview still shows this version.</p>' : '') : `<p style="margin:8px 0">Not written yet.${isNew ? ' <a href="#pull">Write your hypothesis</a>' : ''}</p>`}</div>
  <div class="grid"><div><label for="ivname">Interviewee name</label><input id="ivname" value="${esc(v.interviewee)}" ${dis}></div><div><label for="ivrole">Role/Company</label><input id="ivrole" value="${esc(v.interviewee_role)}" ${dis}></div><div><label for="ivdate">Date</label><input id="ivdate" type="date" value="${esc(v.held_on || '')}" ${dis}></div><div><label for="ivwhere">Where</label><input id="ivwhere" value="${esc(v.location)}" ${dis}></div><div><label for="ivmatch">Matches the target customer above?</label><select id="ivmatch" ${dis}><option value="" ${!v.target_match ? 'selected' : ''}>Choose…</option><option ${v.target_match === 'Yes' ? 'selected' : ''}>Yes</option><option ${v.target_match === 'No' ? 'selected' : ''}>No</option></select></div>${weeks.length > 1 ? `<div><label for="ivwk">Counts in</label><select id="ivwk" ${dis}>${weeks.map(i => `<option value="${i}" ${i === v.week ? 'selected' : ''}>${i ? 'Week ' + i : 'Before Week ' + tStart()}</option>`).join('')}</select></div>` : ''}</div>
  <label>Conducted by</label>${soloSigner(v.conducted_by, lk) ? '' : `<p class="hint">Check everyone who was on the interview. It doesn’t count toward the ${target()} until someone signs it.</p>`}${signBox('ivby', v.conducted_by, lk)}
  ${tbox}
  <label for="ivtr">Transcript</label><p class="hint" id="hivtr">No transcript? Paste in your interview notes.</p><textarea id="ivtr" rows="6" placeholder="Paste transcript" ${dis}>${esc(v.transcript)}</textarea>
  <h2>PULL scorecard</h2><p class="hint">Mark all four. Confirmed and contradicted each need a quote from the transcript.</p><div class="box">${SCN.map((f, j) => `<div class="sc"><b>${f}</b><div><div class="seg">${[['c', 'Confirmed'], ['x', 'Contradicted'], ['n', "Didn't come up"]].map(([k, t]) => `<label><input type="radio" name="s${j}" value="${k}" ${v.scores[j] === k ? 'checked' : ''} ${dis}><span>${t}</span></label>`).join('')}</div><input id="q${j}" style="margin-top:8px" placeholder="Supporting quote" value="${esc(v.quotes[j])}" ${dis}></div></div>`).join('')}</div>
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
  const method = `<label for="xM">Test Type</label><select id="xM" ${dis}><option value="iv" ${e.method === 'iv' ? 'selected' : ''}>Discovery interviews</option><option value="prac" ${e.method === 'prac' ? 'selected' : ''}>Practical test</option></select>
  ${e.method === 'prac' ? `<label for="xKind">Type of practical test</label><select id="xKind" ${dis}>${KINDS.map(k => `<option ${k === e.kind ? 'selected' : ''}>${k}</option>`).join('')}</select>
  <label for="xd">How the test works</label><p class="hint" id="hxd">What you’ll build or offer, exactly what people see (including any price), how you’ll reach them, and the dates it runs. Someone outside the team should be able to rerun it from this description.</p><textarea id="xd" aria-describedby="hxd" rows="4" ${dis}>${esc(e.design)}</textarea>`
    : `<label for="xd">Who you’ll interview</label><p class="hint" id="hxd">The specific type of person, what qualifies them as your target customer, and where you’ll find them.</p><textarea id="xd" aria-describedby="hxd" rows="3" ${dis}>${esc(e.design)}</textarea>
  ${editable || e.questions ? `<label for="xAsk">Questions you’ll ask</label><p class="hint" id="hxAsk">List your 3–5 most important. Ask what people have actually done, spent or tried, not whether they like your idea or would buy it.</p><textarea id="xAsk" aria-describedby="hxAsk" rows="4" ${dis}>${esc(e.questions)}</textarea>` : ''}`}`;
  const kill = e.method === 'iv' ? `<h3 class="subh">Success threshold</h3><p class="hint">The minimum result needed to keep pursuing this idea. Set it before you see any data.</p><label for="xAct">What counts as a yes</label><input id="xAct" ${dis} value="${esc(e.action)}"><div class="grid"><div><label for="xN">Target-customer interviews (5 minimum)</label><input id="xN" type="number" min="5" ${dis} value="${esc(e.n)}"></div><div><label for="xPass">Minimum yeses to pass</label><input id="xPass" type="number" min="1" ${dis} value="${esc(e.pass)}"></div></div>`
    : `<h3 class="subh">Success threshold</h3><p class="hint">The minimum result needed to keep pursuing this idea. Set it before you see any data.</p><div class="grid"><div><label for="xAct">What counts as a yes</label><input id="xAct" ${dis} value="${esc(e.action)}"></div><div><label for="xN">People you plan to reach</label><input id="xN" type="number" min="1" ${dis} value="${esc(e.n)}"></div><div><label for="xPass">Minimum to pass</label><input id="xPass" type="number" min="1" ${dis} value="${esc(e.pass)}"></div></div>`;
  const setup = `<div class="box"><div class="row spread"><h2 style="margin:0">Setup</h2><span class="lock">${editable ? '' : 'Locked'}</span></div>
  <label for="xName">Test name</label><input id="xName" ${dis} value="${esc(e.name)}">
  ${method}<label for="xPred">Prediction</label><p class="hint">What you expect to happen.</p><input id="xPred" ${dis} value="${esc(e.prediction)}">${kill}
  <label>Set up by</label>${editable && !soloSigner(e.set_up_by) ? '<p class="hint">Check everyone who designed this test.</p>' : ''}${signBox('xby', e.set_up_by, !editable)}
  ${editable ? `<div id="xerr"></div><div class="row" style="margin-top:14px"><button class="btn pri" data-saveex="1">${isNew ? 'Save setup' : 'Save changes'}</button><span class="lock">${setupOpen(e) ? `You can edit this until ${dFirst()} ${fmtD(weekStart(e.week))}, 5pm. It locks then.` : 'This week is already under way, so the setup locks when you save.'}</span></div>` : ''}</div>`;
  const top = `<button class="back" data-back="ex">← All tests</button>`;
  if (isNew) return top + `<h1>Set up Week ${e.week} test</h1><p class="sub">Launch ${dFirst()}, ${fmtD(weekStart(e.week))}, after your session. It must end by ${dLast()}, ${fmtD(weekDue(e.week))}. Choose discovery interviews or a practical test.</p>` + setup;
  const o = outcome(saved), head = `<h1>Week ${saved.week}: ${esc(saved.name)}</h1><p class="sub">${saved.method === 'iv' ? 'Interview test' : 'Practical test' + (saved.kind ? ' · ' + esc(saved.kind) : '')}</p>`;
  const result = saved.closed_at ? `<div class="box"><div class="row spread"><h2 style="margin:0">Results</h2>${res(saved)}</div>${resHtml(saved)}${saved.surprise ? `<p style="margin:14px 0 0"><b>Results analysis:</b> ${esc(saved.surprise)}</p>` : ''}${saved.closed_by?.length ? `<p class="lock" style="margin:8px 0 0">Reported by ${esc(saved.closed_by.join(', '))} · ${fmtD(new Date(saved.closed_at))}</p>` : ''}</div>`
    : launched(saved.week) ? `<div class="box quote"><b>Running now.</b> ${saved.method === 'iv' ? `Interviews logged in Week ${saved.week} are scored against the criterion and tallied automatically (${o.got} of ${o.reached} so far).` : ''} Report the results in your PULL Journal by ${dLast()}, ${fmtD(weekDue(saved.week))}.<div style="margin-top:12px"><button class="btn pri" data-goreport="1">Report results</button></div></div>` : '';
  return top + head + setup + result;
}
function calc() {
  const o = $('xres'); if (!o || exSel === 'new') return; const e = teamTests().find(x => x.id === exSel); if (!e) return;
  let r, g;
  if (e.method === 'iv') ({ reached: r, got: g } = tally(e));
  else { if ($('xr').value === '' || $('xg').value === '') { o.innerHTML = '<p class="lock">Enter results to see pass or fail against the success threshold.</p>'; return; } r = +$('xr').value; g = +$('xg').value; }
  const ok = g >= e.pass;
  o.innerHTML = `<div class="result">${ok ? 'Pass' : 'Fail'} · ${g} of ${r}</div><div class="meter"><i style="width:${Math.min(100, g / e.n * 100)}%"></i><b style="left:${Math.min(100, e.pass / e.n * 100)}%"></b></div><p class="lock">Success threshold: ${e.pass} of ${e.n}. Marked automatically.${e.method === 'prac' && r < e.n ? ` Reached ${r} of ${e.n} planned.` : ''}</p>`;
}
function ueOut(c) { return [['Contribution per sale', usd(c.contrib), Math.round(c.margin * 100) + '% margin'], ['Customer lifetime value', usd(c.ltv), 'contribution × purchases × years'], ['Cost to acquire a customer', usd(c.cac), 'reach cost ÷ share who buy'], ['Payback', c.payback ? c.payback.toFixed(1) + ' months' : '—', 'months of contribution to earn back acquisition cost']].map(([a, b, d]) => `<div><div class="lock">${a}</div><div class="v">${b}</div><div class="lock">${d}</div></div>`).join(''); }

// ---------- per-view hooks ----------
let ueCur = null;
const after = {
  experiments: calc,
  pull: updStatus,
  async setup() {
    if (lastSeen) return;
    try {
      const [seen, pw] = await Promise.all([admin({ action: 'last_sign_ins' }), q(sb.from('team_passwords').select('user_id,password'))]);
      lastSeen = Object.fromEntries(seen.logins.map(x => [x.user_id, x.last_sign_in_at])); teamPw = Object.fromEntries(pw.map(x => [x.user_id, x.password]));
    } catch (e) { return fail(e, 'Couldn’t load the logins'); }
    if (view() === 'setup' && pwEdit === null && !Object.keys(pwDraft).length) { const y = scrollY; render(); scrollTo(0, y); }
  },
};

async function admin(body) {
  const { data, error } = await sb.functions.invoke('admin', { body });
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error || error.message);
  return data;
}

const keepScroll = () => { const y = scrollY; render(); scrollTo(0, y); };
const newPassword = () => [...crypto.getRandomValues(new Uint32Array(3))].map(x => WORDS[x % WORDS.length]).join('-');

// ---------- program settings ----------
async function saveCohort(patch) {
  const y = scrollY;
  try { S.cohort = await q(sb.from('cohorts').update(patch).eq('id', S.cohort.id).select().single()); toast('Saved'); } catch (e) { fail(e); }
  render(); scrollTo(0, y);
}
// Move week 1 by n days; moved weeks shift with it, so breaks keep their length.
const shiftWeeks = n => saveCohort({ start_date: iso(addD(startD(), n)), week_starts: Object.fromEntries(Object.entries(moved()).map(([k, d]) => [k, iso(addD(toD(d), n))])) });
function moveWeek(i, v) {
  if (!v) return render();
  if (i === 1) return shiftWeeks(Math.round((toD(v) - startD()) / 864e5));
  if (toD(v) <= weekStart(i - 1)) { toast(`Week ${i} has to start after Week ${i - 1}`, true); return render(); }
  const m = { ...moved() }; delete m[i];
  if (v !== iso(addD(weekStart(i - 1), 7))) m[i] = v;
  // A later moved week can't start before this one.
  for (const k in m) if (+k > i && m[k] <= v) delete m[k];
  saveCohort({ week_starts: m });
}

// ---------- saving ----------
async function saveIv() {
  const g = id => $(id), isNew = ivSel === 'new';
  const row = {
    week: g('ivwk') ? +g('ivwk').value : isNew ? pullWeek() : ivFull.week, held_on: g('ivdate').value || null, interviewee: g('ivname').value.trim(), interviewee_role: g('ivrole').value.trim(), location: g('ivwhere').value, conducted_by: signed$('ivby').join(', '),
    target_match: g('ivmatch').value || null, scores: [0, 1, 2, 3].map(j => document.querySelector(`input[name=s${j}]:checked`)?.value || ''), quotes: [0, 1, 2, 3].map(j => g('q' + j).value),
    surprises: g('ivsur').value, notes: g('ivnotes').value, transcript: g('ivtr').value,
  };
  const cr = document.querySelector('input[name=crit]:checked'); row.criterion = cr ? +cr.value : (isNew ? null : ivFull.criterion); if (g('ivcq')) row.criterion_quote = g('ivcq').value;
  try {
    if (isNew) await q(sb.from('interviews').insert({ ...row, team_id: T(), code: 'new', hyp: (h => hasHyp(h) ? { week: h.week, ...Object.fromEntries(K.map(k => [k, h[k]])) } : null)(curHyp()) }));
    else await q(sb.from('interviews').update(row).eq('id', ivSel));
    await reload('interviews'); ivSel = null; ivFull = null; toast('Interview saved'); render();
  } catch (e) { fail(e); }
}
async function saveEx() {
  const g = id => $(id), v = id => (g(id)?.value || '').trim(), isNew = exSel === 'new';
  const m = g('xM').value, iv = m === 'iv';
  const miss = [['xName', 'test name'], ...(iv ? [['xd', 'who you’ll interview'], ['xAsk', 'questions you’ll ask']] : [['xd', 'how the test works']]), ['xPred', 'prediction'], ['xAct', 'what counts as a yes'], ['xN', iv ? 'number of interviews' : 'how many people'], ['xPass', 'minimum to pass']].filter(([id]) => !v(id)).map(x => x[1]);
  if (iv && v('xN') && +v('xN') < 5) miss.push('at least 5 interviews');
  if (v('xN') && v('xPass') && +v('xPass') > +v('xN')) miss.push('a minimum no bigger than the total');
  const by = signed$('xby'); if (!by.length) miss.push('who set it up');
  if (miss.length) { g('xerr').innerHTML = `<div class="err"><b>Still needed:</b> ${miss.join(', ')}.</div>`; return; }
  const row = { method: m, kind: m === 'prac' ? g('xKind').value : '', name: v('xName'), design: v('xd'), questions: v('xAsk'), prediction: v('xPred'), action: v('xAct'), n: +v('xN'), pass: +v('xPass'), set_up_by: by };
  try {
    if (isNew) await q(sb.from('tests').insert({ ...row, team_id: T(), week: newEx.week })); else await q(sb.from('tests').update(row).eq('id', exSel));
    await reload('tests'); newEx = null; exWork = null; exSel = null; toast('Test saved'); render();
  } catch (e) { fail(e); }
}
// ---------- events ----------
M.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-tab],[data-i],[data-e],[data-new],[data-back],[data-saveiv],[data-deliv],[data-saveex],[data-closeex],[data-submit],[data-revert],[data-ev],[data-team],[data-mklogins],[data-copyroster],[data-dlroster],[data-pwset],[data-pwsave],[data-pwcancel],[data-pwgen],[data-tpshow],[data-tpgen],[data-tpsave],[data-tpcancel],[data-remove],[data-wkreset],[data-preset],[data-rmlogo],[data-rmimg],[data-goreport],[data-jump],[data-resetall],[data-memedit],[data-memdel],[data-memdelyes],[data-memnew],[data-memsave],[data-memcancel]');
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
  if (d.new === 'ex') { exSel = 'new'; newEx = { week: +d.wk, method: 'iv', kind: '', name: '', design: '', questions: '', prediction: '', action: '', n: '', pass: '', measures: [], set_up_by: [] }; render(); return; }
  if (d.back) { ivSel = null; exSel = null; ivFull = null; exWork = null; newEx = null; render(); return; }
  if (d.goreport) { tab = 'journal'; location.hash = 'pull'; return; }
  if (d.memedit !== undefined) { memEdit = d.memedit; memDel = null; render(); return; }
  if (d.memdel !== undefined) { memDel = d.memdel; render(); return; }
  if (d.memnew) { memEdit = 'new'; render(); $('mn').scrollIntoView({ block: 'center' }); $('mn').focus({ preventScroll: true }); return; }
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
    try { rosterOut = (await admin({ action: 'create_team_logins', count })).results; lastSeen = null; await Promise.all([reload('teams'), reload('members')]); render(); }
    catch (e) { fail(e, 'Logins not created'); t.disabled = false; t.textContent = 'Create missing logins'; } return;
  }
  if (d.copyroster || d.dlroster) {
    const site = location.origin + location.pathname, lines = rosterOut.filter(r => r.password);
    if (d.copyroster) { await navigator.clipboard.writeText(lines.map(r => `${r.team}: sign in at ${site} with username ${r.username} and password ${r.password}`).join('\n')); toast('Copied'); }
    else { const csv = 'username,team,password,site\n' + lines.map(r => [r.username, r.team, r.password, site].map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'logins.csv'; a.click(); }
    return;
  }
  if (d.pwset) { pwEdit = d.pwset; pwMsg = ''; const y = scrollY; render(); scrollTo(0, y); $('pwNew').focus(); return; }
  if (d.pwcancel) { pwEdit = null; const y = scrollY; render(); scrollTo(0, y); return; }
  if (d.pwgen) { $('pwNew').value = newPassword(); return; }
  if (d.tpshow) { pwShown.has(d.tpshow) ? pwShown.delete(d.tpshow) : pwShown.add(d.tpshow); return keepScroll(); }
  if (d.tpgen) { pwDraft[d.tpgen] = newPassword(); return keepScroll(); }
  if (d.tpcancel) { delete pwDraft[d.tpcancel]; return keepScroll(); }
  if (d.tpsave) {
    const id = d.tpsave, n = uname(S.members.find(x => x.user_id === id).email), p = pwDraft[id].trim();
    if (p.length < 8) return toast('Use at least 8 characters', true);
    if (!confirm(`Change the password for ${n}? The old one stops working and the team is signed out everywhere.`)) return;
    t.disabled = true;
    try { await admin({ action: 'set_password', user_id: id, password: p }); teamPw[id] = p; delete pwDraft[id]; pwShown.add(id); toast('Password saved'); keepScroll(); }
    catch (e) { t.disabled = false; fail(e, 'Not saved'); } return;
  }
  if (d.pwsave) {
    const m = S.members.find(x => x.user_id === d.pwsave), p = $('pwNew').value.trim();
    if (p.length < 8) { $('pwerr').innerHTML = '<div class="err">Use at least 8 characters.</div>'; return; }
    t.disabled = true;
    try { await admin({ action: 'set_password', user_id: m.user_id, password: p }); pwEdit = null; pwMsg = `Password for <b>${esc(uname(m.email))}</b> is now <span class="mono">${esc(p)}</span>. It won’t be shown again.`; const y = scrollY; render(); scrollTo(0, y); }
    catch (e) { t.disabled = false; fail(e, 'Not saved'); } return;
  }
  if (d.wkreset) { const m = { ...moved() }; delete m[d.wkreset]; return saveCohort({ week_starts: m }); }
  if (d.preset) { const { label, ...p } = PRESETS[d.preset]; if (BRAND.cover === 'image') delete p.cover; BRAND = { ...BRAND, ...p }; return brandChanged(true); }
  if (d.rmlogo) { BRAND.logo = ''; return brandChanged(true); }
  if (d.rmimg) { BRAND.img = ''; if (BRAND.cover === 'image') BRAND.cover = 'gradient'; return brandChanged(true); }
  if (d.remove) {
    const m = S.members.find(x => x.user_id === d.remove); if (!confirm(`Delete the login ${uname(m.email)}? The team’s work stays.`)) return;
    try { await admin({ action: 'remove_member', user_id: d.remove }); await reload('members'); toast('Removed'); render(); }
    catch (e) { fail(e, 'Not removed'); } return;
  }
});
const resDone = e => e.method === 'iv' || (e.reached != null && e.reached !== '' && e.got != null && e.got !== '');
const resHtml = e => { if (!resDone(e)) return '<p class="lock" style="margin:0">Enter your results to see pass or fail against the success threshold.</p>'; const o = outcome(e), ok = o.got >= e.pass, short = e.method === 'prac' && o.reached < e.n; return `<div class="result">${ok ? 'Pass' : 'Fail'} · ${o.got} of ${o.reached}</div><div class="meter"><i style="width:${Math.min(100, o.got / e.n * 100)}%"></i><b style="left:${Math.min(100, e.pass / e.n * 100)}%"></b></div><p class="lock" style="margin:0">Success threshold: ${e.pass} of ${e.n}. Marked automatically.${short ? ` Reached ${o.reached} of ${e.n} planned.` : ''}</p>`; };
const jsteps = () => { const w = pullWeek(), first = !curEntry().prev; return [...(w ? [{ id: 'results', t: 'Test results', req: 1 }, { id: 'interviews', t: 'Interviews' }, { id: 'learned', t: 'What we learned' }] : []), { id: 'hyp', t: !w ? 'Starting hypothesis' : first ? 'Hypothesis' : 'Revised hypothesis', req: first }, ...(w < S.cohort.weeks ? [{ id: 'plan', t: w ? 'Next week’s plan' : `Plan for Week ${tStart()}` }] : []), { id: 'sign', t: 'Sign and submit', req: 1 }]; };
function jstatus() {
  const { cur: c, prev } = curEntry(), w = pullWeek(), tw = testOf(w), n = wkIv(w).length, ch = prev ? K.filter(k => c[k] !== prev[k]) : [];
  const st = {
    results: !tw ? ['warn', 'No test'] : (tw.closed_at || resDone(tw)) ? ['ok', 'Done'] : (tw.reached != null || tw.got != null) ? ['warn', 'In progress'] : ['', 'Not started'],
    interviews: n >= target() ? ['ok', 'Done'] : ['warn', n + ' of ' + target()],
    learned: String(c.learned).trim() ? ['ok', 'Done'] : ['', 'Not started'],
    hyp: K.some(k => !String(c[k] || '').trim()) ? (hasHyp(c) ? ['bad', 'Incomplete'] : ['', 'Not started']) : ch.length ? ['warn', ch.length + ' changed'] : ['ok', prev ? 'Unchanged' : 'Done'],
    plan: String(c.plan).trim() ? ['ok', 'Done'] : ['', 'Not started'],
    sign: !c.submitted_at && soloSigner(c.signed_by) ? ['', 'Not submitted'] : c.signed_by?.length ? ['ok', 'Done'] : ['', 'Not started'],
  };
  return jsteps().map(x => ({ ...x, cls: st[x.id][0], label: st[x.id][1], done: x.id === 'hyp' ? !K.some(k => !String(c[k] || '').trim()) : x.id === 'results' ? !tw || st.results[0] === 'ok' : x.id === 'sign' ? !!(c.signed_by?.length || soloSigner(c.signed_by)) : st[x.id][0] === 'ok' }));
}
function updStatus() {
  if (!$('railnav')) return; const L = jstatus(), { cur, prev } = curEntry();
  L.forEach(x => { const el = $('st-' + x.id); if (el) el.innerHTML = `<span class="tag ${x.cls}">${x.label}</span>`; });
  $('railnav').innerHTML = L.map((x, i) => `<button class="navi" data-jump="sec-${x.id}"><span><span class="lock">${i + 1}</span>&nbsp; ${x.t}</span><span class="tag ${x.cls}">${x.label}</span></button>`).join('');
  const miss = L.filter(x => x.req && !x.done), lf = $('left');
  if (lf) lf.innerHTML = miss.length ? `Before you submit: ${miss.map(x => `<a href="#" data-jump="sec-${x.id}">${x.t.toLowerCase()}</a>`).join(' and ')}.` : `Ready to submit. You can still edit until ${dFirst()}’s session.`;
  if (!miss.length) ['suberr', 'suberr2'].forEach(id => { if ($(id)) $(id).innerHTML = ''; });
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
  if (!confirm(tw && !tw.closed_at ? 'Submit this report? It closes out the Week ' + w + ' test, and its result locks. You can keep editing the rest until ' + dFirst() + '’s session.' : `Submit this ${w ? 'report' : 'hypothesis'}? You can keep editing until ${dFirst()}’s session.`)) return;
  try {
    { const e = curEntry(), solo = soloSigner(e.cur.signed_by); if (solo) e.cur.signed_by = [solo]; if (e.draft) S.pull.push(e.cur); }
    await putPull(); const { cur } = curEntry();
    if (tw && !tw.closed_at) { const upd = { surprise: tw.surprise || '', closed_at: new Date().toISOString(), closed_by: cur.signed_by || [] }; if (tw.method === 'prac') { upd.reached = tw.reached; upd.got = tw.got; } await q(sb.from('tests').update(upd).eq('id', tw.id)); await reload('tests'); }
    const r = await q(sb.from('pull_entries').update({ submitted_at: new Date().toISOString() }).eq('team_id', T()).eq('week', w).select().single());
    S.pull = S.pull.filter(p => p.id !== r.id).concat(r); toast('Submitted'); render();
  } catch (e) { fail(e); }
}

M.addEventListener('change', async ev => {
  const el = ev.target;
  if (el.id === 'xM' && (newEx || exWork)) { const g = id => $(id)?.value ?? ''; Object.assign(exSel === 'new' ? newEx : exWork, { name: g('xName'), prediction: g('xPred'), design: g('xd'), ...($('xAsk') ? { questions: g('xAsk') } : {}), action: g('xAct'), n: g('xN'), pass: g('xPass'), set_up_by: signed$('xby'), method: el.value }); render(); return; }
  if (el.dataset.wkstart) return moveWeek(+el.dataset.wkstart, el.value);
  if (el.id === 'cdow') { let n = (+el.value - startD().getDay() + 7) % 7; if (n > 3) n -= 7; return shiftWeeks(n); }
  if (el.id === 'cs') { const v = +el.value, end = Math.max(S.cohort.weeks, v); return saveCohort({ tracker_start_week: v, weeks: end, tracker_end_week: end }); }
  if (el.id === 'ce') return saveCohort({ weeks: +el.value, tracker_end_week: +el.value });
  if (el.id === 'ci') return saveCohort({ interviews_per_week: Math.max(0, Math.round(+el.value) || 0) });
  if (el.id === 'bfont') { BRAND.font = el.value; return brandChanged(true); }
  if (el.id === 'bcover') { BRAND.cover = el.value; return brandChanged(true); }
  if (el.id === 'blogo') return readImg(el.files[0], 'logo');
  if (el.id === 'bimg') return readImg(el.files[0], 'img');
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
  const bk = { bname: 'name', bshort: 'short', btag: 'tag', bc1: 'c1', bc2: 'c2', brad: 'radius' }[el.id];
  if (bk) { BRAND[bk] = bk === 'radius' ? +el.value : el.value; if (bk === 'radius') $('bradv').textContent = el.value + 'px'; brandChanged(false); return; }
  if (d.teampw) {
    pwDraft[d.teampw] = el.value; if (el.value === (teamPw[d.teampw] ?? '')) delete pwDraft[d.teampw];
    const at = el.selectionStart; keepScroll(); const n = document.querySelector(`[data-teampw="${d.teampw}"]`); n.focus({ preventScroll: true }); n.setSelectionRange(at, at); return;
  }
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
await loadBrand();
start();
